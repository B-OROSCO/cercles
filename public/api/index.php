<?php
// API Cercles. Appels : index.php?a=session|login|logout|data|sync|profile|password|file|upload|delfiles|clearfiles
declare(strict_types=1);
require __DIR__ . '/lib.php';

$a = $_GET['a'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($a === 'session') {
    if (!cx_installed()) cx_json(['installed' => false, 'user' => null]);
    cx_json(['installed' => true, 'user' => cx_user()]);
}
if (!cx_installed()) cx_fail('Application non installée.', 503);
if ($method !== 'GET') cx_require_app_header();

try {
    switch ($a) {
        case 'login': login(); break;
        case 'logout': cx_session(); $_SESSION = []; session_destroy(); cx_json(['ok' => true]);
        case 'data': data(cx_require_user()); break;
        case 'sync': sync(cx_require_user()); break;
        case 'profile': profile(cx_require_user()); break;
        case 'password': password(cx_require_user()); break;
        case 'upload': upload(cx_require_user()); break;
        case 'file': file_get(cx_require_user()); break;
        case 'delfiles': delfiles(cx_require_user()); break;
        case 'clearfiles': clearfiles(cx_require_user()); break;
        default: cx_fail('Action inconnue.', 404);
    }
} catch (Throwable $e) {
    error_log('cercles: ' . $e->getMessage());
    cx_fail('Erreur du serveur.', 500);
}

function login(): void {
    $db = cx_db();
    $ip = substr($_SERVER['REMOTE_ADDR'] ?? '?', 0, 45);
    $db->prepare('DELETE FROM cx_attempts WHERE at < (NOW() - INTERVAL 15 MINUTE)')->execute();
    $st = $db->prepare('SELECT COUNT(*) FROM cx_attempts WHERE ip = ?');
    $st->execute([$ip]);
    if ((int)$st->fetchColumn() >= 10) cx_fail('Trop d\'essais. Réessayez dans un quart d\'heure.', 429);
    $b = cx_body();
    $email = strtolower(trim((string)($b['email'] ?? '')));
    $st = $db->prepare('SELECT id, pass FROM cx_users WHERE email = ?');
    $st->execute([$email]);
    $u = $st->fetch();
    if (!$u || !password_verify((string)($b['password'] ?? ''), $u['pass'])) {
        $db->prepare('INSERT INTO cx_attempts (ip, at) VALUES (?, NOW())')->execute([$ip]);
        usleep(400000);
        cx_fail('E-mail ou mot de passe incorrect.', 401);
    }
    cx_session();
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$u['id'];
    cx_json(['user' => cx_user()]);
}

/** Toutes les données de l'utilisateur, au format de l'application. */
function data(array $u): void {
    $db = cx_db();
    $out = ['cercles' => [], 'personnes' => [], 'evenements' => [], 'liens' => [], 'masques' => [], 'rejets' => []];
    $st = $db->prepare('SELECT coll, data FROM cx_items WHERE owner_id = ?');
    $st->execute([$u['id']]);
    foreach ($st as $r) if (isset($out[$r['coll']])) $out[$r['coll']][] = json_decode($r['data'], true);
    $st = $db->prepare('SELECT data FROM cx_prefs WHERE user_id = ?');
    $st->execute([$u['id']]);
    $p = json_decode((string)($st->fetchColumn() ?: '{}'), true) ?: [];
    $out['masques'] = $p['masques'] ?? [];
    $out['rejets'] = $p['rejets'] ?? [];
    $out['vide'] = !$out['cercles'] && !$out['personnes'] && !$out['evenements'] && !$out['liens'];
    cx_json($out);
}

/** Enregistre les changements : { upsert: { coll: [objets] }, delete: { coll: [ids] }, prefs: {...} }. */
function sync(array $u): void {
    $b = cx_body();
    $db = cx_db();
    $db->beginTransaction();
    $up = $db->prepare('INSERT INTO cx_items (owner_id, coll, id, data, updated) VALUES (?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE data = VALUES(data), updated = NOW()');
    $del = $db->prepare('DELETE FROM cx_items WHERE owner_id = ? AND coll = ? AND id = ?');
    $n = 0;
    foreach (CX_COLLS as $c) {
        foreach (($b['upsert'][$c] ?? []) as $o) {
            if (!is_array($o) || !cx_valid_id($o['id'] ?? null)) continue;
            $json = json_encode($o, JSON_UNESCAPED_UNICODE);
            if (strlen($json) > 4000000) continue;
            $up->execute([$u['id'], $c, $o['id'], $json]); $n++;
        }
        foreach (($b['delete'][$c] ?? []) as $id) if (cx_valid_id($id)) { $del->execute([$u['id'], $c, $id]); $n++; }
    }
    if (isset($b['prefs']) && is_array($b['prefs'])) {
        $p = ['masques' => array_values(array_filter((array)($b['prefs']['masques'] ?? []), 'is_string')), 'rejets' => array_values(array_filter((array)($b['prefs']['rejets'] ?? []), 'is_string'))];
        $db->prepare('INSERT INTO cx_prefs (user_id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)')->execute([$u['id'], json_encode($p, JSON_UNESCAPED_UNICODE)]);
    }
    $db->commit();
    cx_json(['ok' => true, 'n' => $n]);
}

/** Relie le compte à une personne de l'annuaire. */
function profile(array $u): void {
    $b = cx_body();
    $pid = $b['personne_id'] ?? null;
    if ($pid !== null && !cx_valid_id($pid)) cx_fail('Personne invalide.');
    cx_db()->prepare('UPDATE cx_users SET personne_id = ? WHERE id = ?')->execute([$pid, $u['id']]);
    cx_json(['user' => cx_user()]);
}

function password(array $u): void {
    $b = cx_body();
    $st = cx_db()->prepare('SELECT pass FROM cx_users WHERE id = ?');
    $st->execute([$u['id']]);
    if (!password_verify((string)($b['actuel'] ?? ''), (string)$st->fetchColumn())) cx_fail('Mot de passe actuel incorrect.', 403);
    $new = (string)($b['nouveau'] ?? '');
    if (strlen($new) < 10) cx_fail('Le nouveau mot de passe doit faire au moins 10 caractères.');
    cx_db()->prepare('UPDATE cx_users SET pass = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $u['id']]);
    cx_json(['ok' => true]);
}

/* ---------- pièces jointes ---------- */
function upload(array $u): void {
    $id = $_POST['id'] ?? '';
    if (!cx_valid_id($id)) cx_fail('Identifiant invalide.');
    $f = $_FILES['fichier'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) cx_fail($f && in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Fichier trop volumineux pour le serveur.' : 'Envoi du fichier impossible.');
    if ($f['size'] > CX_MAX_FILE) cx_fail('Fichier trop volumineux (25 Mo maximum).');
    $dir = cx_data_dir();
    $name = bin2hex(random_bytes(16));
    if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) cx_fail('Enregistrement du fichier impossible.', 500);
    $type = substr(preg_replace('/[^\w.+\/-]/', '', (string)($_POST['type'] ?? $f['type'] ?? '')), 0, 100);
    $nom = mb_substr((string)($_POST['nom'] ?? $f['name']), 0, 255);
    $db = cx_db();
    $old = $db->prepare('SELECT path FROM cx_files WHERE owner_id = ? AND id = ?');
    $old->execute([$u['id'], $id]);
    if ($p = $old->fetchColumn()) @unlink("$dir/$p");
    $db->prepare('REPLACE INTO cx_files (owner_id, id, nom, type, taille, path) VALUES (?, ?, ?, ?, ?, ?)')->execute([$u['id'], $id, $nom, $type, (int)$f['size'], $name]);
    cx_json(['ok' => true]);
}
function file_get(array $u): void {
    $id = $_GET['id'] ?? '';
    if (!cx_valid_id($id)) cx_fail('Identifiant invalide.');
    $st = cx_db()->prepare('SELECT nom, type, path FROM cx_files WHERE owner_id = ? AND id = ?');
    $st->execute([$u['id'], $id]);
    $f = $st->fetch();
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
