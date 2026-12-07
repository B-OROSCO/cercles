<?php
// Suivi des données : historique des modifications (avec retour en arrière), sauvegardes quotidiennes
// par compte (avec restauration) et rappels d'anniversaires (agenda iCal et e-mail hebdomadaire).
// Chargé par index.php ; jamais appelé directement.
declare(strict_types=1);

const CX_HIST_KEEP = 90 * 86400;   // historique gardé 90 jours
const CX_BACKUPS_KEEP = 30;        // 30 dernières sauvegardes par compte

/* ---------- historique ---------- */

/** Note une modification (avant/après en JSON, null pour un ajout ou une suppression). */
function cx_hist(int $owner, int $by, string $coll, string $id, string $action, ?string $avant, ?string $apres): void {
    static $st = null;
    $st ??= cx_db()->prepare('INSERT INTO cx_hist (owner_id, user_id, coll, item_id, action, avant, apres, quand) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    $st->execute([$owner, $by, $coll, $id, $action, $avant, $apres, cx_time()]);
}
/** Données actuelles d'un objet, ou null. */
function cx_item(int $owner, string $coll, string $id): ?string {
    static $st = null;
    $st ??= cx_db()->prepare('SELECT data FROM cx_items WHERE owner_id = ? AND coll = ? AND id = ?');
    $st->execute([$owner, $coll, $id]);
    $d = $st->fetchColumn();
    return $d === false || $d === null ? null : (string)$d;
}
/** Résumé lisible d'un objet pour l'historique (sans les photos ni les pièces jointes). */
function cx_hist_label(string $coll, ?array $o): array {
    if (!$o) return [];
    if ($coll === 'liens') return ['a' => $o['a'] ?? '', 'b' => $o['b'] ?? '', 'type' => $o['type'] ?? '', 'libelle' => $o['libelle'] ?? ''];
    return ['nom' => (string)($o['nom'] ?? $o['titre'] ?? '')];
}
/** Champs modifiés entre deux versions. */
function cx_hist_fields(?array $a, ?array $b): array {
    if (!$a || !$b) return [];
    $out = [];
    $v = fn($x) => ($x === '' || $x === [] || $x === false) ? null : $x; // vide = absent
    foreach (array_unique(array_merge(array_keys($a), array_keys($b))) as $k) if (json_encode($v($a[$k] ?? null)) !== json_encode($v($b[$k] ?? null))) $out[] = $k;
    return $out;
}
/** Les 300 dernières modifications de mes données (par moi ou par ceux à qui je les partage). */
function hist(array $u): void {
    $db = cx_db();
    $page = max(0, (int)($_GET['page'] ?? 0));
    $st = $db->prepare('SELECT h.id, h.coll, h.item_id, h.action, h.avant, h.apres, h.quand, h.user_id, u.email FROM cx_hist h LEFT JOIN cx_users u ON u.id = h.user_id WHERE h.owner_id = ? ORDER BY h.id DESC LIMIT 301 OFFSET ' . ($page * 300));
    $st->execute([$u['id']]);
    $rows = $st->fetchAll();
    $out = [];
    foreach (array_slice($rows, 0, 300) as $r) {
        $a = $r['avant'] !== null ? json_decode((string)$r['avant'], true) : null;
        $b = $r['apres'] !== null ? json_decode((string)$r['apres'], true) : null;
        $out[] = ['id' => (int)$r['id'], 'coll' => $r['coll'], 'item' => $r['item_id'], 'action' => $r['action'], 'quand' => $r['quand'],
            'par' => (int)$r['user_id'] === (int)$u['id'] ? '' : (string)($r['email'] ?? '?'),
            'avant' => cx_hist_label($r['coll'], $a), 'apres' => cx_hist_label($r['coll'], $b), 'champs' => cx_hist_fields($a, $b)];
    }
    cx_json(['liste' => $out, 'suite' => count($rows) > 300]);
}
/** Annule une modification : l'objet reprend sa version d'avant (ou disparaît s'il venait d'être ajouté). */
function undo(array $u): void {
    $b = cx_body(); $db = cx_db(); $me = (int)$u['id'];
    $st = $db->prepare('SELECT * FROM cx_hist WHERE id = ? AND owner_id = ?');
    $st->execute([(int)($b['id'] ?? 0), $me]);
    $h = $st->fetch();
    if (!$h || !in_array($h['coll'], CX_COLLS, true)) cx_fail('Modification introuvable.', 404);
    $db->beginTransaction();
    $cur = cx_item($me, $h['coll'], $h['item_id']);
    if ($h['avant'] === null) {
        $db->prepare('DELETE FROM cx_items WHERE owner_id = ? AND coll = ? AND id = ?')->execute([$me, $h['coll'], $h['item_id']]);
        if ($h['coll'] === 'cercles') $db->prepare('DELETE FROM cx_shares WHERE owner_id = ? AND cercle_id = ?')->execute([$me, $h['item_id']]);
    } else {
        $db->prepare(cx_upsert('cx_items', ['owner_id', 'coll', 'id', 'data', 'updated'], ['owner_id', 'coll', 'id']))->execute([$me, $h['coll'], $h['item_id'], $h['avant'], cx_time()]);
    }
    cx_hist($me, $me, $h['coll'], $h['item_id'], 'annulation', $cur, $h['avant']);
    $db->commit();
    cx_json(['ok' => true]);
}

/* ---------- sauvegardes quotidiennes par compte ---------- */

function cx_backup_dir(int $uid): string { return cx_data_dir() . "/sauvegardes/u$uid"; }
/** Mes données (sans les partages reçus ni les pièces jointes), au format d'import de l'application. */
function cx_user_data(int $uid): array {
    $db = cx_db();
    $out = ['cercles' => [], 'personnes' => [], 'evenements' => [], 'liens' => []];
    $st = $db->prepare('SELECT coll, data FROM cx_items WHERE owner_id = ? ORDER BY coll, id');
    $st->execute([$uid]);
    foreach ($st as $r) if (isset($out[$r['coll']])) $out[$r['coll']][] = json_decode((string)$r['data'], true);
    $st = $db->prepare('SELECT data FROM cx_prefs WHERE user_id = ?');
    $st->execute([$uid]);
    $p = json_decode((string)($st->fetchColumn() ?: '{}'), true) ?: [];
    foreach (['masques', 'rejets', 'ignores'] as $k) $out[$k] = $p[$k] ?? [];
    return $out;
}
/**
 * Sauvegarde du jour (une par jour, au premier chargement de l'application), seulement si les données ont changé
 * depuis la précédente. $tag : sauvegarde ponctuelle (avant une restauration), toujours faite.
 */
function cx_user_backup(int $uid, string $tag = ''): ?string {
    $dir = cx_backup_dir($uid);
    $key = $tag ? date('Y-m-d_His') . "_$tag" : date('Y-m-d');
    if (!$tag && is_file("$dir/$key.json.gz")) return null;
    $d = cx_user_data($uid);
    if (!$d['cercles'] && !$d['personnes'] && !$d['evenements'] && !$d['liens']) return null;
    $json = json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $hash = md5($json);
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) return null;
    $last = cx_backup_list($uid)[0] ?? null;
    if (!$tag && $last && ($last['hash'] ?? '') === $hash) return null;
    file_put_contents("$dir/$key.json.gz", gzencode($json, 6));
    file_put_contents("$dir/$key.meta", json_encode(['hash' => $hash, 'quand' => cx_time(), 'tag' => $tag, 'n' => array_map('count', array_intersect_key($d, array_flip(CX_COLLS)))]));
    // On garde les CX_BACKUPS_KEEP plus récentes.
    foreach (array_slice(cx_backup_list($uid), CX_BACKUPS_KEEP) as $old) { @unlink("$dir/{$old['cle']}.json.gz"); @unlink("$dir/{$old['cle']}.meta"); }
    return $key;
}
/** Sauvegardes d'un compte, de la plus récente à la plus ancienne. */
function cx_backup_list(int $uid): array {
    $dir = cx_backup_dir($uid); $out = [];
    foreach (glob("$dir/*.meta") ?: [] as $f) {
        $m = json_decode((string)file_get_contents($f), true) ?: [];
        $k = basename($f, '.meta');
        if (!is_file("$dir/$k.json.gz")) continue;
        $out[] = ['cle' => $k, 'quand' => $m['quand'] ?? '', 'tag' => $m['tag'] ?? '', 'n' => $m['n'] ?? [], 'taille' => filesize("$dir/$k.json.gz"), 'hash' => $m['hash'] ?? ''];
    }
    usort($out, fn($a, $b) => strcmp((string)$b['quand'], (string)$a['quand']));
    return $out;
}
function cx_valid_backup(string $k): bool { return preg_match('/^\d{4}-\d{2}-\d{2}(_\d{6}_[a-z-]+)?$/', $k) === 1; }
function backups(array $u): void {
    cx_json(['liste' => array_map(fn($b) => array_diff_key($b, ['hash' => 1]), cx_backup_list((int)$u['id']))]);
}
/** Télécharge une sauvegarde (fichier JSON réimportable dans l'application). */
function backup_get(array $u): void {
    $k = (string)($_GET['cle'] ?? '');
    $f = cx_backup_dir((int)$u['id']) . "/$k.json.gz";
    if (!cx_valid_backup($k) || !is_file($f)) cx_fail('Sauvegarde introuvable.', 404);
    header('Content-Type: application/json; charset=utf-8');
    header("Content-Disposition: attachment; filename=\"cercles-$k.json\"");
    header('Cache-Control: no-store');
    echo gzdecode((string)file_get_contents($f));
    exit;
}
/** Remet mes données dans l'état d'une sauvegarde (l'état actuel est d'abord sauvegardé). */
function restore(array $u): void {
    $me = (int)$u['id']; $k = (string)(cx_body()['cle'] ?? '');
    $f = cx_backup_dir($me) . "/$k.json.gz";
    if (!cx_valid_backup($k) || !is_file($f)) cx_fail('Sauvegarde introuvable.', 404);
    $d = json_decode((string)gzdecode((string)file_get_contents($f)), true);
    if (!is_array($d)) cx_fail('Sauvegarde illisible.', 500);
    $avant = cx_user_backup($me, 'avant-restauration');
    $db = cx_db();
    $db->beginTransaction();
    $db->prepare('DELETE FROM cx_items WHERE owner_id = ?')->execute([$me]);
    $ins = $db->prepare('INSERT INTO cx_items (owner_id, coll, id, data, updated) VALUES (?, ?, ?, ?, ?)');
    foreach (CX_COLLS as $c) foreach (($d[$c] ?? []) as $o) if (is_array($o) && cx_valid_id($o['id'] ?? null)) $ins->execute([$me, $c, $o['id'], json_encode($o, JSON_UNESCAPED_UNICODE), cx_time()]);
    $p = ['masques' => $d['masques'] ?? [], 'rejets' => $d['rejets'] ?? [], 'ignores' => $d['ignores'] ?? []];
    $db->prepare(cx_upsert('cx_prefs', ['user_id', 'data'], ['user_id']))->execute([$me, json_encode($p, JSON_UNESCAPED_UNICODE)]);
    // Partages de cercles qui n'existent plus.
    $ids = array_map(fn($c) => (string)($c['id'] ?? ''), $d['cercles'] ?? []);
    $st = $db->prepare('SELECT DISTINCT cercle_id FROM cx_shares WHERE owner_id = ?'); $st->execute([$me]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $cid) if (!in_array((string)$cid, $ids, true)) $db->prepare('DELETE FROM cx_shares WHERE owner_id = ? AND cercle_id = ?')->execute([$me, $cid]);
    cx_hist($me, $me, '', $k, 'restauration', null, null);
    $db->commit();
    cx_json(['ok' => true, 'avant' => $avant]);
}

/* ---------- rappels : agenda iCal et e-mail ---------- */

/** Réglage de rappel d'un compte (kind : ics = jeton d'abonnement, mail = e-mail hebdomadaire). */
function cx_token(int $uid, string $kind): ?string {
    $st = cx_db()->prepare('SELECT token FROM cx_tokens WHERE user_id = ? AND kind = ?');
    $st->execute([$uid, $kind]);
    $t = $st->fetchColumn();
    return $t === false ? null : (string)$t;
}
function cx_base_url(): string {
    $host = preg_replace('/[^A-Za-z0-9.:-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    $dir = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/api/index.php'))), '/');
    return (cx_https() ? 'https' : 'http') . "://$host$dir/";
}
/** Adresse de la tâche planifiée (facultative) qui envoie les e-mails même si personne n'ouvre l'application. */
function cx_cron_key(): string { $c = require cx_config_path(); return substr(hash_hmac('sha256', 'cercles-rappels', json_encode($c)), 0, 32); }
function reminders(array $u): void {
    $me = (int)$u['id'];
    $t = cx_token($me, 'ics');
    cx_json(['ics' => $t ? cx_base_url() . "index.php?a=ics&t=$t" : null, 'mail' => cx_token($me, 'mail') !== null,
        'cron' => $u['role'] === 'admin' ? cx_base_url() . 'index.php?a=cron&k=' . cx_cron_key() : null]);
}
function reminders_set(array $u): void {
    $b = cx_body(); $db = cx_db(); $me = (int)$u['id'];
    $del = $db->prepare('DELETE FROM cx_tokens WHERE user_id = ? AND kind = ?');
    $put = $db->prepare(cx_upsert('cx_tokens', ['user_id', 'kind', 'token'], ['user_id', 'kind']));
    if (($b['ics'] ?? '') === 'creer') $put->execute([$me, 'ics', bin2hex(random_bytes(20))]);
    if (($b['ics'] ?? '') === 'supprimer') $del->execute([$me, 'ics']);
    if (isset($b['mail'])) $b['mail'] ? $put->execute([$me, 'mail', date('Y-m-d')]) : $del->execute([$me, 'mail']);
    reminders($u);
}
/** Personnes visibles par un compte : les siennes et celles qu'on lui partage. */
function cx_people_of(int $uid): array {
    $st = cx_db()->prepare("SELECT data FROM cx_items WHERE owner_id = ? AND coll = 'personnes'");
    $st->execute([$uid]);
    $ps = [];
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $j) { $p = json_decode((string)$j, true); if (is_array($p)) $ps[$p['id']] = $p; }
    foreach (cx_shared_view($uid) as $v) foreach (($v['items']['personnes'] ?? []) as $id => [$p]) $ps[$id] ??= cx_shared_mask($v, 'personnes', $p);
    return $ps;
}
/** Anniversaires de naissance et de mariage / PACS (sans divorce enregistré, conjoints en vie) : [{type, mm, jj, annee, ids}]. */
function cx_anniversaries(array $ps): array {
    $out = []; $seen = [];
    foreach ($ps as $p) {
        if (!empty($p['deces'])) continue;
        if (preg_match('/^(\d{4}|-)-(\d{2})-(\d{2})$/', (string)($p['naissance'] ?? ''), $m)) $out[] = ['type' => 'naissance', 'mm' => (int)$m[2], 'jj' => (int)$m[3], 'annee' => $m[1] === '-' ? null : (int)$m[1], 'ids' => [$p['id']]];
        foreach (($p['dates'] ?? []) as $d) {
            if (!in_array($d['type'] ?? '', ['mariage', 'pacs'], true) || empty($d['avec']) || !isset($ps[$d['avec']]) || !empty($ps[$d['avec']]['deces'])) continue;
            $pair = [$p['id'], $d['avec']]; sort($pair); $k = implode('|', $pair) . '|' . $d['type'];
            if (isset($seen[$k])) continue; $seen[$k] = 1;
            $div = false;
            foreach ([$p, $ps[$d['avec']]] as $x) foreach (($x['dates'] ?? []) as $y) if (($y['type'] ?? '') === 'divorce' && in_array($y['avec'] ?? '', $pair, true)) $div = true;
            if ($div || !preg_match('/^(\d{4}|-)-(\d{2})-(\d{2})$/', (string)($d['date'] ?? ''), $m)) continue;
            $out[] = ['type' => $d['type'], 'mm' => (int)$m[2], 'jj' => (int)$m[3], 'annee' => $m[1] === '-' ? null : (int)$m[1], 'ids' => $pair];
        }
    }
    return $out;
}
function cx_ics_esc(string $s): string { return str_replace(["\\", ';', ',', "\n"], ["\\\\", '\;', '\\,', '\\n'], $s); }
/** Agenda iCal d'un compte (abonnement : l'application d'agenda le relit d'elle-même). */
function ics(): void {
    $t = (string)($_GET['t'] ?? '');
    if (!preg_match('/^[a-f0-9]{40}$/', $t)) cx_fail('Lien inconnu.', 404);
    $st = cx_db()->prepare("SELECT user_id FROM cx_tokens WHERE kind = 'ics' AND token = ?");
    $st->execute([$t]);
    $uid = $st->fetchColumn();
    if ($uid === false) cx_fail('Lien inconnu.', 404);
    $ps = cx_people_of((int)$uid);
    $L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cercles//Anniversaires//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Anniversaires (Cercles)', 'X-PUBLISHED-TTL:PT12H'];
    foreach (cx_anniversaries($ps) as $a) {
        $nom = implode(' et ', array_map(fn($id) => (string)($ps[$id]['nom'] ?? '?'), $a['ids']));
        $titre = $a['type'] === 'naissance' ? "Anniversaire de $nom" : ($a['type'] === 'pacs' ? "Anniversaire de PACS de $nom" : "Anniversaire de mariage de $nom");
        $y = $a['annee'] ?? 2000; $start = sprintf('%04d%02d%02d', $y, $a['mm'], $a['jj']);
        if ($a['mm'] === 2 && $a['jj'] === 29) $start = sprintf('%04d0228', $y);
        $L = array_merge($L, ['BEGIN:VEVENT', 'UID:' . md5(implode('|', $a['ids']) . $a['type']) . '@cercles', 'DTSTAMP:' . gmdate('Ymd\THis\Z'), "DTSTART;VALUE=DATE:$start", 'RRULE:FREQ=YEARLY',
            'SUMMARY:' . cx_ics_esc($titre), 'DESCRIPTION:' . cx_ics_esc($a['annee'] ? ($a['type'] === 'naissance' ? "Né·e en {$a['annee']}" : "Depuis {$a['annee']}") : ''), 'TRANSP:TRANSPARENT',
            'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', 'DESCRIPTION:' . cx_ics_esc($titre), 'END:VALARM', 'END:VEVENT']);
    }
    $L[] = 'END:VCALENDAR';
    header('Content-Type: text/calendar; charset=utf-8');
    header('Content-Disposition: inline; filename="anniversaires.ics"');
    header('Cache-Control: no-store');
    echo implode("\r\n", array_map(fn($l) => wordwrap($l, 74, "\r\n ", true), $L)) . "\r\n";
    exit;
}
/** Anniversaires des $jours prochains jours pour un compte : [[date, texte]]. */
function cx_upcoming(int $uid, int $jours = 7): array {
    $ps = cx_people_of($uid); $out = [];
    $today = new DateTimeImmutable('today');
    foreach (cx_anniversaries($ps) as $a) {
        for ($k = 0; $k < $jours; $k++) {
            $d = $today->modify("+$k day");
            $mm = $a['mm']; $jj = $a['jj'];
            if ($mm === 2 && $jj === 29 && !checkdate(2, 29, (int)$d->format('Y'))) $jj = 28;
            if ((int)$d->format('n') !== $mm || (int)$d->format('j') !== $jj) continue;
            $nom = implode(' et ', array_map(fn($id) => (string)($ps[$id]['nom'] ?? '?'), $a['ids']));
            $n = $a['annee'] ? (int)$d->format('Y') - $a['annee'] : null;
            $txt = $a['type'] === 'naissance' ? "$nom" . ($n !== null ? " ($n ans)" : '') : "$nom : " . ($n !== null ? "$n an" . ($n > 1 ? 's' : '') . ' de ' : 'anniversaire de ') . ($a['type'] === 'pacs' ? 'PACS' : 'mariage');
            $out[] = [$d->format('Y-m-d'), $a['type'] === 'naissance' ? "Anniversaire de $txt" : $txt];
        }
    }
    usort($out, fn($x, $y) => strcmp($x[0], $y[0]));
    return $out;
}
/**
 * E-mails de la semaine : au premier appel de chaque semaine (chargement de l'application par n'importe qui,
 * ou tâche planifiée), chaque compte abonné reçoit les anniversaires des 7 jours à venir.
 */
function cx_reminders_run(bool $force = false): int {
    $stamp = cx_data_dir() . '/.rappels-' . date('o-W');
    if (!$force && is_file($stamp)) return 0;
    @touch($stamp);
    foreach (glob(cx_data_dir() . '/.rappels-*') ?: [] as $f) if ($f !== $stamp) @unlink($f);
    $st = cx_db()->query("SELECT u.id, u.email FROM cx_tokens t JOIN cx_users u ON u.id = t.user_id WHERE t.kind = 'mail' AND u.pass NOT LIKE '!%'");
    $n = 0;
    $jours = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
    $mois = ['', 'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    foreach ($st->fetchAll() as $u) {
        $l = cx_upcoming((int)$u['id']);
        if (!$l) continue;
        $body = "Bonjour,\n\nLes anniversaires des 7 prochains jours dans vos cercles :\n\n";
        foreach ($l as [$d, $t]) { $x = new DateTimeImmutable($d); $body .= '- ' . $jours[(int)$x->format('w')] . ' ' . (int)$x->format('j') . ' ' . $mois[(int)$x->format('n')] . " : $t\n"; }
        $body .= "\nPour ne plus recevoir ce message : Données > Rappels, dans l'application.\n" . preg_replace('#api/$#', '', cx_base_url()) . "\n";
        $host = preg_replace('/^www\./', '', preg_replace('/:\d+$/', '', preg_replace('/[^A-Za-z0-9.:-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost'))));
        $h = "From: Cercles <no-reply@$host>\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\nMIME-Version: 1.0";
        if (@mail((string)$u['email'], '=?UTF-8?B?' . base64_encode('Anniversaires de la semaine') . '?=', $body, $h)) $n++;
    }
    return $n;
}
function cron(): void {
    if (!hash_equals(cx_cron_key(), (string)($_GET['k'] ?? ''))) cx_fail('Clé inconnue.', 403);
    cx_json(['ok' => true, 'envoyes' => cx_reminders_run()]);
}
/** Ménage : historique trop ancien. */
function cx_hist_cleanup(): void { cx_db()->prepare('DELETE FROM cx_hist WHERE quand < ?')->execute([cx_time(-CX_HIST_KEEP)]); }
