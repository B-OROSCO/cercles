<?php
// API Cercles. Appels : index.php?a=session|login|logout|data|sync|profile|skin|password|delete_me|file|fileids|upload|delfiles|clearfiles|users|share|invitation|accept|invite|admin_users|admin_user|backup
// |hist|undo|backups|backup_get|restore|reminders|reminders_set|ics|cron
// |lien|lien_email|reinit|connexion|code|appareils|mail_cfg (accès : acces.php)
declare(strict_types=1);
require __DIR__ . '/lib.php';
require __DIR__ . '/suivi.php';
require __DIR__ . '/acces.php';

$a = $_GET['a'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($a === 'lien' && cx_installed()) { try { lien_info(); } catch (Throwable $e) { error_log('cercles: ' . $e->getMessage()); cx_fail('Erreur du serveur.', 500); } }
if ($a === 'invitation' && cx_installed()) { try { invitation_info(); } catch (Throwable $e) { error_log('cercles: ' . $e->getMessage()); cx_fail('Erreur du serveur.', 500); } }
if ($a === 'session') {
    if (!cx_installed()) cx_json(['installed' => false, 'user' => null]);
    try { $u = cx_user(); } catch (Throwable $e) { error_log('cercles: ' . $e->getMessage()); cx_fail('Erreur du serveur.', 500); }
    // Rappels par e-mail de la semaine (une fois par semaine, au premier passage).
    if ($u) { try { cx_note_app_url($u); cx_reminders_run(); } catch (Throwable $e) { error_log('cercles: ' . $e->getMessage()); } }
    cx_json(['installed' => true, 'user' => $u, 'contact' => $u ? cx_contact() : null]);
}
if (!cx_installed()) cx_fail('Application non installée.', 503);
// Agenda iCal et tâche planifiée : sans connexion, protégés par un jeton.
if ($a === 'ics' || $a === 'cron') { try { $a === 'ics' ? ics() : cron(); } catch (Throwable $e) { error_log('cercles: ' . $e->getMessage()); cx_fail('Erreur du serveur.', 500); } }
// Lecture seule en GET ; tout ce qui modifie passe par POST, avec l'en-tête de l'application.
const CX_GET = ['data', 'file', 'fileids', 'users', 'admin_users', 'backup', 'hist', 'backups', 'backup_get', 'reminders', 'appareils', 'mail_cfg'];
if (!in_array($a, CX_GET, true) && $method !== 'POST') cx_fail('Méthode non autorisée.', 405);
if ($method !== 'GET') cx_require_app_header();

try {
    switch ($a) {
        case 'login': login(); break;
        case 'logout': cx_remember_forget(); cx_logout_session(); cx_json(['ok' => true]);
        case 'lien_email': lien_email(); break;
        case 'reinit': reinit(); break;
        case 'connexion': connexion(); break;
        case 'code': code(); break;
        case 'appareils': appareils(cx_require_user()); break;
        case 'mail_cfg': mail_cfg(cx_require_admin()); break;
        case 'data': data(cx_require_user()); break;
        case 'sync': sync(cx_require_user()); break;
        case 'profile': profile(cx_require_user()); break;
        case 'skin': skin(cx_require_user()); break;
        case 'password': password(cx_require_user()); break;
        case 'delete_me': delete_me(cx_require_user()); break;
        case 'upload': upload(cx_require_user()); break;
        case 'file': file_get(cx_require_user()); break;
        case 'fileids': fileids(cx_require_user()); break;
        case 'delfiles': delfiles(cx_require_user()); break;
        case 'clearfiles': clearfiles(cx_require_user()); break;
        case 'users': users(cx_require_user()); break;
        case 'share': share(cx_require_user()); break;
        case 'accept': accept(); break;
        case 'invite': invite(cx_require_admin()); break;
        case 'admin_users': admin_users(cx_require_admin()); break;
        case 'admin_user': admin_user(cx_require_admin()); break;
        case 'backup': backup(cx_require_admin()); break;
        case 'hist': hist(cx_require_user()); break;
        case 'undo': undo(cx_require_user()); break;
        case 'backups': backups(cx_require_user()); break;
        case 'backup_get': backup_get(cx_require_user()); break;
        case 'restore': restore(cx_require_user()); break;
        case 'reminders': reminders(cx_require_user()); break;
        case 'reminders_set': reminders_set(cx_require_user()); break;
        default: cx_fail('Action inconnue.', 404);
    }
} catch (Throwable $e) {
    error_log('cercles: ' . $e->getMessage());
    cx_fail('Erreur du serveur.', 500);
}

function login(): void {
    $db = cx_db();
    $ip = substr($_SERVER['REMOTE_ADDR'] ?? '?', 0, 45);
    $db->prepare('DELETE FROM cx_attempts WHERE tried < ?')->execute([cx_time(-900)]);
    $b = cx_body();
    $email = strtolower(trim((string)($b['email'] ?? '')));
    // Essais comptés par adresse IP et par compte (empreinte de l'e-mail, rangée dans la même colonne).
    $acct = 'u:' . substr(hash('sha256', $email), 0, 40);
    $st = $db->prepare('SELECT SUM(CASE WHEN ip = ? THEN 1 ELSE 0 END) AS n_ip, SUM(CASE WHEN ip = ? THEN 1 ELSE 0 END) AS n_compte FROM cx_attempts WHERE ip IN (?, ?)');
    $st->execute([$ip, $acct, $ip, $acct]);
    $r = $st->fetch(PDO::FETCH_NUM) ?: [0, 0];
    $r = array_values((array)$r);
    if ((int)($r[0] ?? 0) >= 10 || (int)($r[1] ?? 0) >= 10) cx_fail('Trop d\'essais. Réessayez dans un quart d\'heure.', 429);
    $st = $db->prepare('SELECT id, pass FROM cx_users WHERE email = ?');
    $st->execute([$email]);
    $u = $st->fetch();
    // Même temps de réponse, que le compte existe ou non : on ne peut pas deviner les adresses inscrites.
    $hash = $u ? (string)$u['pass'] : '$2y$10$wcyxS82.MueJS3ge9/m./ejEiW4oiCfVVNh49MQKmCvFPJawhwNiS';
    $ok = password_verify((string)($b['password'] ?? ''), $hash) && $u;
    if (!$ok) {
        $ins = $db->prepare('INSERT INTO cx_attempts (ip, tried) VALUES (?, ?)');
        $ins->execute([$ip, cx_time()]);
        $ins->execute([$acct, cx_time()]);
        usleep(400000);
        cx_fail('E-mail ou mot de passe incorrect.', 401);
    }
    if (password_needs_rehash($u['pass'], PASSWORD_DEFAULT)) {
        $db->prepare('UPDATE cx_users SET pass = ? WHERE id = ?')->execute([password_hash((string)$b['password'], PASSWORD_DEFAULT), $u['id']]);
    }
    cx_open((int)$u['id'], !empty($b['souvenir']));
    try { cx_cleanup(); cx_hist_cleanup(); cx_note_app_url(cx_user() ?? ['role' => '']); } catch (Throwable $e) { error_log('cercles: ' . $e->getMessage()); }
    cx_json(['user' => cx_user(), 'contact' => cx_contact()]);
}

/** Toutes les données de l'utilisateur, au format de l'application. */
function data(array $u): void {
    $db = cx_db();
    // Sauvegarde du jour (si les données ont changé depuis la dernière).
    try { cx_user_backup((int)$u['id']); } catch (Throwable $e) { error_log('cercles: sauvegarde ' . $e->getMessage()); }
    $out = ['cercles' => [], 'personnes' => [], 'evenements' => [], 'liens' => [], 'masques' => [], 'rejets' => [], 'ignores' => []];
    $st = $db->prepare('SELECT coll, data FROM cx_items WHERE owner_id = ?');
    $st->execute([$u['id']]);
    foreach ($st as $r) if (isset($out[$r['coll']])) $out[$r['coll']][] = json_decode($r['data'], true);
    $p = cx_prefs((int)$u['id']);
    $out['masques'] = $p['masques'] ?? [];
    $out['rejets'] = $p['rejets'] ?? [];
    $out['ignores'] = $p['ignores'] ?? [];
    $out['skin'] = $p['skin'] ?? '';
    $out['vide'] = !$out['cercles'] && !$out['personnes'] && !$out['evenements'] && !$out['liens'];
    // Ce que les autres partagent avec moi, marqué _o (propriétaire) et _w (modifiable).
    $out['recus'] = [];
    foreach (cx_shared_view((int)$u['id']) as $o => $v) {
        foreach ($v['items'] as $c => $list) foreach ($list as [$obj, $w]) { $obj = cx_shared_mask($v, $c, $obj); $obj['_o'] = $o; $obj['_w'] = $w; $out[$c][] = $obj; }
        foreach ($v['cercles'] as $cid => $w) $out['recus'][] = ['owner' => $o, 'email' => $v['email'], 'cercle' => (string)$cid, 'droit' => $w ? 'modifier' : 'lire'];
    }
    $st = $db->prepare('SELECT s.cercle_id, s.user_id, s.droit, u.email FROM cx_shares s JOIN cx_users u ON u.id = s.user_id WHERE s.owner_id = ? ORDER BY u.email');
    $st->execute([$u['id']]);
    $out['donnes'] = array_map(fn($r) => ['cercle' => $r['cercle_id'], 'user' => (int)$r['user_id'], 'email' => $r['email'], 'droit' => $r['droit']], $st->fetchAll());
    cx_json($out);
}

/**
 * Enregistre les changements : { upsert: { coll: [objets] }, delete: { coll: [id | {id, o}] }, prefs: {...} }.
 * Un objet marqué _o appartient à un autre utilisateur : il n'est enregistré chez lui que si le partage le permet.
 * Les refus sont renvoyés pour que l'application revienne à la version du serveur.
 */
function sync(array $u): void {
    $b = cx_body();
    $db = cx_db();
    $me = (int)$u['id'];
    $view = null;
    $refus = [];
    $db->beginTransaction();
    $up = $db->prepare(cx_upsert('cx_items', ['owner_id', 'coll', 'id', 'data', 'updated'], ['owner_id', 'coll', 'id']));
    $del = $db->prepare('DELETE FROM cx_items WHERE owner_id = ? AND coll = ? AND id = ?');
    $delShares = $db->prepare('DELETE FROM cx_shares WHERE owner_id = ? AND cercle_id = ?');
    $ex = $db->prepare('SELECT 1 FROM cx_items WHERE owner_id = ? AND coll = ? AND id = ?');
    $n = 0;
    foreach (CX_COLLS as $c) {
        foreach (($b['upsert'][$c] ?? []) as $o) {
            if (!is_array($o) || !cx_valid_id($o['id'] ?? null)) continue;
            $owner = isset($o['_o']) ? (int)$o['_o'] : $me;
            unset($o['_o'], $o['_w']);
            if ($owner !== $me) {
                $view ??= cx_shared_view($me);
                $v = $view[$owner] ?? null;
                $old = $v['items'][$c][$o['id']] ?? null;
                if ($v) $o = cx_shared_unmask($v, $c, $o, $old[0] ?? null);
                $ok = $v && ($old ? $old[1] && cx_shared_update_ok($v, $c, $old[0], $o) : cx_shared_can_write($v, $c, $o));
                if ($ok && !$old) {
                    // Nouvel objet : son identifiant ne doit pas écraser un objet du propriétaire qui n'est pas partagé.
                    $ex->execute([$owner, $c, $o['id']]);
                    $ok = !$ex->fetchColumn();
                }
                if (!$ok) { $refus[] = ['coll' => $c, 'id' => $o['id']]; continue; }
            }
            $json = json_encode($o, JSON_UNESCAPED_UNICODE);
            if (strlen($json) > 4000000) { $refus[] = ['coll' => $c, 'id' => $o['id']]; continue; }
            $prev = cx_item($owner, $c, $o['id']);
            if ($prev !== null && json_decode($prev, true) == $o) continue; // rien de changé
            $up->execute([$owner, $c, $o['id'], $json, cx_time()]); $n++;
            cx_hist($owner, $me, $c, $o['id'], $prev === null ? 'ajout' : 'modification', $prev, $json);
        }
        foreach (($b['delete'][$c] ?? []) as $d) {
            $id = is_array($d) ? ($d['id'] ?? null) : $d;
            if (!cx_valid_id($id)) continue;
            $owner = is_array($d) && isset($d['o']) ? (int)$d['o'] : $me;
            if ($owner !== $me) {
                $view ??= cx_shared_view($me);
                $old = $view[$owner]['items'][$c][$id] ?? null;
                if (!$old || !$old[1] || !cx_shared_delete_ok($view[$owner], $c, $old[0])) { $refus[] = ['coll' => $c, 'id' => $id]; continue; }
            }
            $prev = cx_item($owner, $c, $id);
            $del->execute([$owner, $c, $id]); $n++;
            if ($prev !== null) cx_hist($owner, $me, $c, $id, 'suppression', $prev, null);
            if ($c === 'cercles' && $owner === $me) $delShares->execute([$me, $id]);
        }
    }
    if (isset($b['prefs']) && is_array($b['prefs'])) {
        $p = ['masques' => array_values(array_filter((array)($b['prefs']['masques'] ?? []), 'is_string')), 'rejets' => array_values(array_filter((array)($b['prefs']['rejets'] ?? []), 'is_string')), 'ignores' => array_values(array_filter((array)($b['prefs']['ignores'] ?? []), 'is_string'))] + cx_prefs($me);
        $db->prepare(cx_upsert('cx_prefs', ['user_id', 'data'], ['user_id']))->execute([$me, json_encode($p, JSON_UNESCAPED_UNICODE)]);
    }
    $db->commit();
    cx_json(['ok' => true, 'n' => $n, 'refus' => $refus]);
}

/**
 * Les autres utilisateurs, pour choisir avec qui partager.
 * L'administrateur voit tous les comptes ; les autres ne voient que les comptes avec qui un partage existe déjà
 * (dans un sens ou dans l'autre), et partagent avec quelqu'un de nouveau en saisissant son adresse.
 */
function users(array $u): void {
    $sql = $u['role'] === 'admin'
        ? "SELECT id, email FROM cx_users WHERE id <> ? AND pass NOT LIKE '!%' ORDER BY email"
        : "SELECT id, email FROM cx_users WHERE id <> ? AND pass NOT LIKE '!%' AND id IN (SELECT user_id FROM cx_shares WHERE owner_id = ? UNION SELECT owner_id FROM cx_shares WHERE user_id = ?) ORDER BY email";
    $st = cx_db()->prepare($sql);
    $st->execute($u['role'] === 'admin' ? [$u['id']] : [$u['id'], $u['id'], $u['id']]);
    cx_json(['users' => array_map(fn($r) => ['id' => (int)$r['id'], 'email' => $r['email']], $st->fetchAll())]);
}
/** Partage d'un de mes cercles : { cercle, user, droit: 'lire' | 'modifier' | null (retirer) }. */
function share(array $u): void {
    $b = cx_body();
    $db = cx_db();
    $cid = $b['cercle'] ?? null; $to = (int)($b['user'] ?? 0); $droit = $b['droit'] ?? null;
    if (!cx_valid_id($cid)) cx_fail('Cercle invalide.');
    if (!$to && isset($b['email'])) {
        // Partage avec une adresse saisie (les utilisateurs non administrateurs ne voient pas la liste des comptes).
        $st = $db->prepare("SELECT id FROM cx_users WHERE email = ? AND pass NOT LIKE '!%'");
        $st->execute([strtolower(trim((string)$b['email']))]);
        $to = (int)$st->fetchColumn();
        if (!$to) cx_fail('Aucun compte actif avec cette adresse. L\'administrateur peut en créer un.');
    }
    $st = $db->prepare("SELECT 1 FROM cx_items WHERE owner_id = ? AND coll = 'cercles' AND id = ?");
    $st->execute([$u['id'], $cid]);
    if (!$st->fetchColumn()) cx_fail('Ce cercle n\'est pas à vous, ou il n\'est pas encore enregistré.', 403);
    if ($droit === null) {
        $db->prepare('DELETE FROM cx_shares WHERE owner_id = ? AND cercle_id = ? AND user_id = ?')->execute([$u['id'], $cid, $to]);
        cx_json(['ok' => true]);
    }
    if (!in_array($droit, ['lire', 'modifier'], true)) cx_fail('Droit invalide.');
    $st = $db->prepare('SELECT 1 FROM cx_users WHERE id = ? AND id <> ?');
    $st->execute([$to, $u['id']]);
    if (!$st->fetchColumn()) cx_fail('Utilisateur inconnu.');
    $db->prepare(cx_upsert('cx_shares', ['owner_id', 'cercle_id', 'user_id', 'droit'], ['owner_id', 'cercle_id', 'user_id']))->execute([$u['id'], $cid, $to, $droit]);
    $st = $db->prepare('SELECT email FROM cx_users WHERE id = ?');
    $st->execute([$to]);
    cx_json(['ok' => true, 'user' => $to, 'email' => $st->fetchColumn()]);
}

/** Relie le compte à une personne de l'annuaire. */
function profile(array $u): void {
    $b = cx_body();
    $pid = $b['personne_id'] ?? null;
    if ($pid !== null && !cx_valid_id($pid)) cx_fail('Personne invalide.');
    cx_db()->prepare('UPDATE cx_users SET personne_id = ? WHERE id = ?')->execute([$pid, $u['id']]);
    cx_json(['user' => cx_user()]);
}

/** Skin choisi dans Mon compte : rangé avec les préférences du compte, il suit l'utilisateur sur tous ses appareils. */
function skin(array $u): void {
    $k = (string)(cx_body()['skin'] ?? '');
    if (!preg_match('/^[a-z]{1,20}$/', $k)) cx_fail('Skin inconnu.');
    $p = ['skin' => $k] + cx_prefs((int)$u['id']);
    cx_db()->prepare(cx_upsert('cx_prefs', ['user_id', 'data'], ['user_id']))->execute([$u['id'], json_encode($p, JSON_UNESCAPED_UNICODE)]);
    cx_json(['skin' => $k]);
}

function password(array $u): void {
    $b = cx_body();
    $st = cx_db()->prepare('SELECT pass FROM cx_users WHERE id = ?');
    $st->execute([$u['id']]);
    if (!password_verify((string)($b['actuel'] ?? ''), (string)$st->fetchColumn())) cx_fail('Mot de passe actuel incorrect.', 403);
    $new = (string)($b['nouveau'] ?? '');
    if (strlen($new) < 10) cx_fail('Le nouveau mot de passe doit faire au moins 10 caractères.');
    cx_db()->prepare('UPDATE cx_users SET pass = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $u['id']]);
    // Nouveau mot de passe : les autres appareils mémorisés et les liens en cours ne valent plus.
    cx_remember_revoke((int)$u['id'], true);
    cx_db()->prepare('DELETE FROM cx_links WHERE user_id = ?')->execute([$u['id']]);
    cx_json(['ok' => true]);
}

/** L'utilisateur supprime son compte et toutes ses données (droit à l'effacement). Mot de passe exigé. */
function delete_me(array $u): void {
    $b = cx_body();
    $db = cx_db();
    $st = $db->prepare('SELECT pass FROM cx_users WHERE id = ?');
    $st->execute([$u['id']]);
    if (!password_verify((string)($b['password'] ?? ''), (string)$st->fetchColumn())) cx_fail('Mot de passe incorrect.', 403);
    if ($u['role'] === 'admin') {
        $st = $db->prepare("SELECT COUNT(*) FROM cx_users WHERE role = 'admin' AND id <> ?");
        $st->execute([$u['id']]);
        if (!(int)$st->fetchColumn()) cx_fail('Vous êtes le seul administrateur : nommez-en un autre avant de supprimer votre compte.');
    }
    cx_delete_account((int)$u['id']);
    cx_logout_session();
    cx_json(['ok' => true]);
}
/** Adresse à contacter pour les questions sur les données (le premier administrateur). */
function cx_contact(): ?string {
    $st = cx_db()->query("SELECT email FROM cx_users WHERE role = 'admin' ORDER BY id LIMIT 1");
    return $st->fetchColumn() ?: null;
}

/* ---------- pièces jointes ---------- */
function upload(array $u): void {
    $id = $_POST['id'] ?? '';
    if (!cx_valid_id($id)) cx_fail('Identifiant invalide.');
    $f = $_FILES['fichier'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) cx_fail($f && in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Fichier trop volumineux pour le serveur.' : 'Envoi du fichier impossible.');
    if ($f['size'] > CX_MAX_FILE) cx_fail('Fichier trop volumineux (25 Mo maximum).');
    // Fichier d'un évènement partagé avec moi en modification : il est rangé chez le propriétaire.
    $owner = (int)$u['id'];
    if (!empty($_POST['o']) && (int)$_POST['o'] !== $owner) {
        $v = cx_shared_view($owner)[(int)$_POST['o']] ?? null;
        if (!$v || !array_filter($v['cercles'])) cx_fail('Ce partage ne permet pas d\'ajouter des fichiers.', 403);
        $owner = (int)$_POST['o'];
        // Remplacer un fichier existant du propriétaire : seulement s'il est joint à un évènement modifiable partagé.
        $st = cx_db()->prepare('SELECT 1 FROM cx_files WHERE owner_id = ? AND id = ?');
        $st->execute([$owner, $id]);
        if ($st->fetchColumn() && !cx_shared_file_writable($v, $id)) cx_fail('Ce partage ne permet pas de remplacer ce fichier.', 403);
    }
    // Place occupée par les pièces jointes du compte (le fichier remplacé ne compte pas).
    $st = cx_db()->prepare('SELECT COALESCE(SUM(taille), 0) FROM cx_files WHERE owner_id = ? AND id <> ?');
    $st->execute([$owner, $id]);
    if ((int)$st->fetchColumn() + (int)$f['size'] > CX_QUOTA) cx_fail('Espace des pièces jointes plein (' . (CX_QUOTA >> 20) . ' Mo par compte). Supprimez des fichiers avant d\'en ajouter.', 413);
    $dir = cx_data_dir();
    $name = bin2hex(random_bytes(16));
    if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) cx_fail('Enregistrement du fichier impossible.', 500);
    $type = substr(preg_replace('/[^\w.+\/-]/', '', (string)($_POST['type'] ?? $f['type'] ?? '')), 0, 100);
    $nom = mb_substr((string)($_POST['nom'] ?? $f['name']), 0, 255);
    $db = cx_db();
    $old = $db->prepare('SELECT path FROM cx_files WHERE owner_id = ? AND id = ?');
    $old->execute([$owner, $id]);
    if ($p = $old->fetchColumn()) @unlink("$dir/$p");
    $db->prepare(cx_upsert('cx_files', ['owner_id', 'id', 'nom', 'type', 'taille', 'path'], ['owner_id', 'id']))->execute([$owner, $id, $nom, $type, (int)$f['size'], $name]);
    cx_json(['ok' => true]);
}
function file_get(array $u): void {
    $id = $_GET['id'] ?? '';
    if (!cx_valid_id($id)) cx_fail('Identifiant invalide.');
    $st = cx_db()->prepare('SELECT owner_id, nom, type, path FROM cx_files WHERE id = ? ORDER BY CASE WHEN owner_id = ? THEN 0 ELSE 1 END');
    $st->execute([$id, $u['id']]);
    $f = null;
    $view = null;
    foreach ($st->fetchAll() as $r) {
        if ((int)$r['owner_id'] === (int)$u['id']) { $f = $r; break; }
        // Fichier d'un autre : visible seulement s'il est joint à un évènement partagé avec moi,
        $view ??= cx_shared_view((int)$u['id']);
        foreach ($view[(int)$r['owner_id']]['items']['evenements'] ?? [] as [$e]) {
            foreach ((array)($e['fichiers'] ?? []) as $x) if (($x['id'] ?? '') === $id) { $f = $r; break 3; }
        }
        // ou portrait d'une personne partagée avec moi.
        foreach ($view[(int)$r['owner_id']]['items']['personnes'] ?? [] as [$p]) {
            foreach ((array)($p['portraits'] ?? []) as $x) if (($x['id'] ?? '') === $id) { $f = $r; break 3; }
        }
    }
    if (!$f || !is_file(cx_data_dir() . '/' . $f['path'])) cx_fail('Fichier introuvable.', 404);
    // Seuls les images et les PDF s'affichent ; le reste est toujours téléchargé, jamais exécuté.
    $inline = preg_match('#^(image/(png|jpe?g|gif|webp|avif|bmp)|application/pdf)$#i', $f['type']) === 1;
    header('Content-Type: ' . ($inline ? $f['type'] : 'application/octet-stream'));
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . "; filename*=UTF-8''" . rawurlencode($f['nom']));
    header('Cache-Control: private, max-age=86400');
    readfile(cx_data_dir() . '/' . $f['path']);
    exit;
}
/** Identifiants des fichiers rangés sur le serveur pour ce compte (pour savoir lesquels une sauvegarde doit renvoyer). */
function fileids(array $u): void {
    $st = cx_db()->prepare('SELECT id FROM cx_files WHERE owner_id = ?');
    $st->execute([$u['id']]);
    cx_json(['ids' => array_map('strval', $st->fetchAll(PDO::FETCH_COLUMN))]);
}
function delfiles(array $u): void {
    $ids = array_filter((array)(cx_body()['ids'] ?? []), 'cx_valid_id');
    $db = cx_db();
    $sel = $db->prepare('SELECT path FROM cx_files WHERE owner_id = ? AND id = ?');
    $del = $db->prepare('DELETE FROM cx_files WHERE owner_id = ? AND id = ?');
    foreach ($ids as $id) {
        $sel->execute([$u['id'], $id]);
        if ($p = $sel->fetchColumn()) @unlink(cx_data_dir() . "/$p");
        $del->execute([$u['id'], $id]);
    }
    cx_json(['ok' => true]);
}
function clearfiles(array $u): void {
    $db = cx_db();
    $st = $db->prepare('SELECT path FROM cx_files WHERE owner_id = ?');
    $st->execute([$u['id']]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $p) @unlink(cx_data_dir() . "/$p");
    $db->prepare('DELETE FROM cx_files WHERE owner_id = ?')->execute([$u['id']]);
    cx_json(['ok' => true]);
}

/* ---------- invitations et administration ---------- */
function cx_require_admin(): array {
    $u = cx_require_user();
    if ($u['role'] !== 'admin') cx_fail('Réservé à l\'administrateur.', 403);
    return $u;
}
/** Crée un jeton d'invitation : seul son empreinte est gardée en base. */
function new_invite(int $uid): string {
    $t = bin2hex(random_bytes(24));
    cx_db()->prepare('UPDATE cx_users SET invite_token = ?, invite_expires = ? WHERE id = ?')->execute([hash('sha256', $t), cx_time(7 * 86400), $uid]);
    return $t;
}
function invite_user(string $t): ?array {
    if (!preg_match('/^[a-f0-9]{48}$/', $t)) return null;
    $st = cx_db()->prepare('SELECT id, email, pass FROM cx_users WHERE invite_token = ? AND invite_expires > ?');
    $st->execute([hash('sha256', $t), cx_time()]);
    return $st->fetch() ?: null;
}
function invitation_info(): void {
    $u = invite_user((string)($_GET['t'] ?? ''));
    if (!$u) cx_fail('Ce lien d\'invitation n\'est plus valable. Demandez-en un nouveau à l\'administrateur.', 404);
    cx_json(['email' => $u['email'], 'actif' => !str_starts_with((string)$u['pass'], '!')]);
}
/** L'invité choisit son mot de passe et se trouve connecté. */
function accept(): void {
    $b = cx_body();
    $u = invite_user((string)($b['token'] ?? ''));
    if (!$u) cx_fail('Ce lien d\'invitation n\'est plus valable. Demandez-en un nouveau à l\'administrateur.', 404);
    $p = (string)($b['password'] ?? '');
    if (strlen($p) < 10) cx_fail('Le mot de passe doit faire au moins 10 caractères.');
    cx_db()->prepare('UPDATE cx_users SET pass = ?, invite_token = NULL, invite_expires = NULL WHERE id = ?')->execute([password_hash($p, PASSWORD_DEFAULT), $u['id']]);
    cx_open((int)$u['id'], !empty($b['souvenir']));
    cx_json(['user' => cx_user(), 'contact' => cx_contact()]);
}
/** Compte créé depuis une personne : { personne_id, email, partages: [{ cercle, droit }] }. */
function invite(array $admin): void {
    $b = cx_body();
    $db = cx_db();
    $email = strtolower(trim((string)($b['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) cx_fail('Adresse e-mail invalide.');
    $pid = $b['personne_id'] ?? null;
    if ($pid !== null && !cx_valid_id($pid)) cx_fail('Personne invalide.');
    $st = $db->prepare('SELECT 1 FROM cx_users WHERE email = ?');
    $st->execute([$email]);
    if ($st->fetchColumn()) cx_fail('Un compte existe déjà avec cette adresse.');
    $db->beginTransaction();
    $ins = $db->prepare("INSERT INTO cx_users (email, pass, role, personne_id, created) VALUES (?, ?, 'user', ?, ?)" . (cx_pg() ? ' RETURNING id' : ''));
    $ins->execute([$email, cx_unusable_pass(), $pid, cx_time()]);
    $uid = (int)(cx_pg() ? $ins->fetchColumn() : $db->lastInsertId());
    $own = $db->prepare("SELECT 1 FROM cx_items WHERE owner_id = ? AND coll = 'cercles' AND id = ?");
    $sh = $db->prepare(cx_upsert('cx_shares', ['owner_id', 'cercle_id', 'user_id', 'droit'], ['owner_id', 'cercle_id', 'user_id']));
    foreach ((array)($b['partages'] ?? []) as $p) {
        $cid = $p['cercle'] ?? null; $droit = ($p['droit'] ?? '') === 'modifier' ? 'modifier' : 'lire';
        if (!cx_valid_id($cid)) continue;
        $own->execute([$admin['id'], $cid]);
        if ($own->fetchColumn()) $sh->execute([$admin['id'], $cid, $uid, $droit]);
    }
    $t = new_invite($uid);
    $db->commit();
    cx_json(['id' => $uid, 'token' => $t]);
}
function admin_users(array $admin): void {
    $rows = cx_db()->query("SELECT u.id, u.email, u.role, u.personne_id, u.created, CASE WHEN u.invite_token IS NULL THEN 0 ELSE 1 END AS invite, u.invite_expires,
        CASE WHEN u.pass LIKE '!%' THEN 0 ELSE 1 END AS active,
        (SELECT MAX(h.quand) FROM cx_hist h WHERE h.user_id = u.id) AS last,
        (SELECT COUNT(*) FROM cx_items i WHERE i.owner_id = u.id AND i.coll = 'personnes') AS n
        FROM cx_users u ORDER BY u.email")->fetchAll();
    cx_json(['now' => cx_time(), 'users' => array_map(fn($r) => ['id' => (int)$r['id'], 'email' => $r['email'], 'role' => $r['role'], 'personne_id' => $r['personne_id'], 'created' => $r['created'], 'invite' => (bool)$r['invite'], 'expires' => $r['invite_expires'], 'active' => (bool)$r['active'], 'last' => $r['last'], 'n' => (int)$r['n']], $rows)]);
}
/** { id, action: 'lien' (nouveau lien, sert aussi à réinitialiser le mot de passe) | 'supprimer' | 'role', role } */
function admin_user(array $admin): void {
    $b = cx_body();
    $db = cx_db();
    $id = (int)($b['id'] ?? 0);
    $st = $db->prepare('SELECT id FROM cx_users WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetchColumn()) cx_fail('Utilisateur inconnu.', 404);
    switch ($b['action'] ?? '') {
        case 'lien':
            cx_json(['token' => new_invite($id)]);
        case 'role':
            if ($id === (int)$admin['id']) cx_fail('Vous ne pouvez pas changer votre propre rôle.');
            $db->prepare('UPDATE cx_users SET role = ? WHERE id = ?')->execute([($b['role'] ?? '') === 'admin' ? 'admin' : 'user', $id]);
            cx_json(['ok' => true]);
        case 'supprimer':
            if ($id === (int)$admin['id']) cx_fail('Vous ne pouvez pas supprimer votre propre compte d\'ici : passez par Mon compte.');
            cx_delete_account($id);
            cx_json(['ok' => true]);
    }
    cx_fail('Action inconnue.');
}

/**
 * Sauvegarde complète du serveur, pour l'administrateur : toutes les tables (sans les jetons d'invitation)
 * et toutes les pièces jointes, dans un .zip (ou un .json sans pièces jointes si l'extension zip manque).
 */
function backup(array $admin): void {
    $db = cx_db();
    $out = ['cercles_backup' => 1, 'schema' => CX_SCHEMA, 'date' => cx_time(), 'tables' => []];
    $out['tables']['cx_users'] = $db->query('SELECT id, email, pass, role, personne_id, created FROM cx_users ORDER BY id')->fetchAll();
    foreach (['cx_items', 'cx_prefs', 'cx_files', 'cx_shares'] as $t) $out['tables'][$t] = $db->query("SELECT * FROM $t")->fetchAll();
    $name = 'cercles-serveur-' . date('Y-m-d');
    $json = json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!class_exists('ZipArchive')) {
        header('Content-Type: application/json; charset=utf-8');
        header("Content-Disposition: attachment; filename=\"$name.json\"");
        header('Cache-Control: no-store');
        echo $json;
        exit;
    }
    $tmp = tempnam(sys_get_temp_dir(), 'cxb');
    $zip = new ZipArchive();
    if ($zip->open($tmp, ZipArchive::OVERWRITE) !== true) cx_fail('Création de la sauvegarde impossible.', 500);
    $zip->addFromString('cercles.json', $json);
    foreach ($out['tables']['cx_files'] as $f) {
        $p = cx_data_dir() . '/' . $f['path'];
        if (preg_match('/^[a-f0-9]{32}$/', (string)$f['path']) && is_file($p)) $zip->addFile($p, 'fichiers/' . $f['path']);
    }
    $zip->close();
    header('Content-Type: application/zip');
    header("Content-Disposition: attachment; filename=\"$name.zip\"");
    header('Content-Length: ' . filesize($tmp));
    header('Cache-Control: no-store');
    readfile($tmp);
    @unlink($tmp);
    exit;
}
