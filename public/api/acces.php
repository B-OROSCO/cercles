<?php
// Accès au compte : « Se souvenir de moi » (appareil mémorisé), mot de passe oublié et connexion sans mot de passe
// (liens à usage unique envoyés par e-mail), envoi des e-mails de l'application.
declare(strict_types=1);

const CX_RM_COOKIE = 'cercles_rm';
const CX_LINK_TTL = ['reinit' => 3600, 'connexion' => 900, 'code' => 900];   // lien « nouveau mot de passe » : 1 h ; lien et code de connexion : 15 min
const CX_CODE_TRIES = 5;                                     // code de connexion : 5 essais, puis il faut en demander un autre
const CX_RM_GRACE = 120;                                     // ancien jeton encore accepté 2 min après sa rotation (onglets ouverts en même temps)

/* ---------- réglages du serveur ---------- */

function cx_setting(string $k): ?string {
    $st = cx_db()->prepare('SELECT v FROM cx_settings WHERE k = ?');
    $st->execute([$k]);
    $v = $st->fetchColumn();
    return $v === false ? null : (string)$v;
}
function cx_setting_set(string $k, ?string $v): void {
    if ($v === null || $v === '') { cx_db()->prepare('DELETE FROM cx_settings WHERE k = ?')->execute([$k]); return; }
    cx_db()->prepare(cx_upsert('cx_settings', ['k', 'v'], ['k']))->execute([$k, $v]);
}
/**
 * Adresse publique de l'application, utilisée dans les liens envoyés par e-mail.
 * Elle est relevée quand un administrateur utilise l'application, jamais depuis une requête anonyme :
 * un en-tête Host falsifié ne peut donc pas détourner un lien de réinitialisation.
 */
function cx_app_url(): ?string { return cx_setting('app_url'); }
function cx_note_app_url(array $u): void {
    if ($u['role'] !== 'admin') return;
    $url = preg_replace('#api/$#', '', cx_base_url());
    if (cx_app_url() !== $url) cx_setting_set('app_url', $url);
}
function cx_mail_from(): string {
    $f = cx_setting('mail_from');
    if ($f) return $f;
    $host = (string)parse_url((string)(cx_app_url() ?? ''), PHP_URL_HOST);
    if ($host === '') $host = preg_replace('/:\d+$/', '', preg_replace('/[^A-Za-z0-9.:-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')));
    return 'no-reply@' . preg_replace('/^www\./', '', $host);
}

/** Envoie un e-mail texte (fonction mail() de PHP, qui passe par le serveur d'envoi de l'hébergeur). */
function cx_mail(string $to, string $subject, string $body): bool {
    if (getenv('CERCLES_MAIL_LOG')) { // tests : l'e-mail est écrit dans un fichier au lieu d'être envoyé
        file_put_contents((string)getenv('CERCLES_MAIL_LOG'), json_encode(['to' => $to, 'subject' => $subject, 'body' => $body]) . "\n", FILE_APPEND);
        return true;
    }
    $from = cx_mail_from();
    if (!filter_var($from, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/', $to . $from)) return false;
    $h = "From: Cercles <$from>\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\nMIME-Version: 1.0\r\nAuto-Submitted: auto-generated";
    $s = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    // -f : adresse d'enveloppe identique à l'expéditeur (meilleure délivrabilité chez LWS) ; sans, si l'hébergeur le refuse.
    if (@mail($to, $s, $body, $h, '-f' . $from)) return true;
    return @mail($to, $s, $body, $h);
}

/* ---------- « Se souvenir de moi » ---------- */

function cx_rm_cookie(string $value, int $expires): void {
    $c = cx_cookie_params();
    unset($c['lifetime']);
    setcookie(CX_RM_COOKIE, $value, ['expires' => $expires] + $c);
    if ($value === '') unset($_COOKIE[CX_RM_COOKIE]); else $_COOKIE[CX_RM_COOKIE] = $value;
}
/** Cookie lu : [sélecteur, valideur] ou null. */
function cx_rm_read(): ?array {
    $v = (string)($_COOKIE[CX_RM_COOKIE] ?? '');
    return preg_match('/^([a-f0-9]{24})\.([a-f0-9]{64})$/', $v, $m) ? [$m[1], $m[2]] : null;
}
/** Nom court de l'appareil (navigateur et système), pour la liste des appareils mémorisés. Rien de plus n'est gardé. */
function cx_device_label(): string {
    $ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
    $b = 'Navigateur';
    foreach (['Edg/' => 'Edge', 'OPR/' => 'Opera', 'Firefox/' => 'Firefox', 'Chrome/' => 'Chrome', 'Safari/' => 'Safari'] as $k => $n) if (strpos($ua, $k) !== false) { $b = $n; break; }
    $o = '';
    foreach (['iPhone' => 'iPhone', 'iPad' => 'iPad', 'Android' => 'Android', 'Windows' => 'Windows', 'Mac OS X' => 'Mac', 'CrOS' => 'ChromeOS', 'Linux' => 'Linux'] as $k => $n) if (strpos($ua, $k) !== false) { $o = $n; break; }
    return $o ? "$b · $o" : $b;
}
/** Mémorise cet appareil : jeton aléatoire dans un cookie HttpOnly, seule son empreinte est en base. */
function cx_remember_issue(int $uid): void {
    cx_remember_forget();
    $sel = bin2hex(random_bytes(12)); $val = bin2hex(random_bytes(32));
    cx_db()->prepare('INSERT INTO cx_remember (selector, user_id, hash, expires, created, appareil) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$sel, $uid, hash('sha256', $val), cx_time(CX_REMEMBER), cx_time(), cx_device_label()]);
    cx_rm_cookie("$sel.$val", time() + CX_REMEMBER);
}
/**
 * Pas de session, mais un appareil mémorisé : la session est rouverte et le jeton remplacé (rotation).
 * Un jeton qui ne correspond pas (copié puis déjà utilisé ailleurs) fait oublier l'appareil.
 */
function cx_remember_restore(): void {
    $c = cx_rm_read();
    if (!$c) { if (isset($_COOKIE[CX_RM_COOKIE])) cx_rm_cookie('', time() - 3600); return; }
    [$sel, $val] = $c;
    $db = cx_db();
    $st = $db->prepare('SELECT r.user_id, r.hash, r.prev, r.rotated, u.pass FROM cx_remember r JOIN cx_users u ON u.id = r.user_id WHERE r.selector = ? AND r.expires > ?');
    $st->execute([$sel, cx_time()]);
    $r = $st->fetch();
    $h = hash('sha256', $val);
    if (!$r || strpos((string)$r['pass'], '!') === 0) { cx_rm_cookie('', time() - 3600); return; }
    if (hash_equals((string)$r['hash'], $h)) {
        $new = bin2hex(random_bytes(32));
        $db->prepare('UPDATE cx_remember SET prev = ?, hash = ?, rotated = ?, expires = ? WHERE selector = ?')
            ->execute([$h, hash('sha256', $new), cx_time(), cx_time(CX_REMEMBER), $sel]);
        cx_login_session((int)$r['user_id']);
        cx_rm_cookie("$sel.$new", time() + CX_REMEMBER);
        return;
    }
    // Deux requêtes parties en même temps avec l'ancien cookie : la seconde est acceptée sans nouvelle rotation.
    if ($r['prev'] && hash_equals((string)$r['prev'], $h) && $r['rotated'] && strtotime((string)$r['rotated']) > time() - CX_RM_GRACE) {
        cx_login_session((int)$r['user_id']);
        return;
    }
    $db->prepare('DELETE FROM cx_remember WHERE selector = ?')->execute([$sel]);
    cx_rm_cookie('', time() - 3600);
}
/** Oublie cet appareil (déconnexion). */
function cx_remember_forget(): void {
    $c = cx_rm_read();
    if ($c) cx_db()->prepare('DELETE FROM cx_remember WHERE selector = ?')->execute([$c[0]]);
    if (isset($_COOKIE[CX_RM_COOKIE])) cx_rm_cookie('', time() - 3600);
}
/** Oublie les appareils d'un compte, sauf éventuellement celui-ci. */
function cx_remember_revoke(int $uid, bool $keepThis): void {
    $c = $keepThis ? cx_rm_read() : null;
    if ($c) cx_db()->prepare('DELETE FROM cx_remember WHERE user_id = ? AND selector <> ?')->execute([$uid, $c[0]]);
    else cx_db()->prepare('DELETE FROM cx_remember WHERE user_id = ?')->execute([$uid]);
}
/** Ouvre la session après une connexion réussie, et mémorise l'appareil si demandé. */
function cx_open(int $uid, bool $souvenir): void {
    cx_login_session($uid);
    if ($souvenir) cx_remember_issue($uid); else cx_remember_forget();
}

/** Appareils mémorisés du compte ; { oublier: 'autres' | sélecteur } pour en oublier. */
function appareils(array $u): void {
    $me = (int)$u['id'];
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $b = cx_body();
        $o = (string)($b['oublier'] ?? '');
        if ($o === 'autres') cx_remember_revoke($me, true);
        elseif (preg_match('/^[a-f0-9]{8}$/', $o)) {
            // L'appareil est désigné par le début de son sélecteur (le sélecteur entier n'est jamais renvoyé au navigateur).
            $c = cx_rm_read();
            $st = cx_db()->prepare('SELECT selector FROM cx_remember WHERE user_id = ?');
            $st->execute([$me]);
            foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $s) if (substr((string)$s, 0, 8) === $o) {
                if ($c && $c[0] === $s) cx_remember_forget();
                else cx_db()->prepare('DELETE FROM cx_remember WHERE selector = ? AND user_id = ?')->execute([$s, $me]);
            }
        }
    }
    $c = cx_rm_read();
    $st = cx_db()->prepare('SELECT selector, appareil, created, rotated FROM cx_remember WHERE user_id = ? AND expires > ? ORDER BY created DESC');
    $st->execute([$me, cx_time()]);
    cx_json(['appareils' => array_map(fn($r) => ['id' => substr((string)$r['selector'], 0, 8), 'nom' => $r['appareil'], 'depuis' => $r['created'], 'vu' => $r['rotated'] ?: $r['created'], 'ici' => $c && $c[0] === $r['selector']], $st->fetchAll())]);
}

/* ---------- liens envoyés par e-mail ---------- */

/** Essais limités : par adresse IP (empreinte) et par compte, sur 15 minutes. */
function cx_link_throttle(string $email): bool {
    $db = cx_db();
    $db->prepare('DELETE FROM cx_attempts WHERE tried < ?')->execute([cx_time(-900)]);
    $ip = 'mi:' . substr(hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? '?')), 0, 40);
    $acct = 'ma:' . substr(hash('sha256', $email), 0, 40);
    $st = $db->prepare('SELECT SUM(CASE WHEN ip = ? THEN 1 ELSE 0 END) AS n_ip, SUM(CASE WHEN ip = ? THEN 1 ELSE 0 END) AS n_compte FROM cx_attempts WHERE ip IN (?, ?)');
    $st->execute([$ip, $acct, $ip, $acct]);
    $r = array_values((array)($st->fetch(PDO::FETCH_NUM) ?: [0, 0]));
    if ((int)($r[0] ?? 0) >= 10 || (int)($r[1] ?? 0) >= 3) return false;
    $ins = $db->prepare('INSERT INTO cx_attempts (ip, tried) VALUES (?, ?)');
    $ins->execute([$ip, cx_time()]);
    $ins->execute([$acct, cx_time()]);
    return true;
}
/** Crée un lien à usage unique (seule son empreinte est gardée) et remplace le précédent du même type. */
function cx_link_new(int $uid, string $kind): string {
    $t = bin2hex(random_bytes(24));
    $db = cx_db();
    $db->prepare('DELETE FROM cx_links WHERE user_id = ? AND kind = ?')->execute([$uid, $kind]);
    $db->prepare('INSERT INTO cx_links (token, user_id, kind, expires) VALUES (?, ?, ?, ?)')->execute([hash('sha256', $t), $uid, $kind, cx_time(CX_LINK_TTL[$kind])]);
    return $t;
}
/** Compte correspondant à un lien encore valable, ou null. */
function cx_link_user(string $t, string $kind): ?array {
    if (!preg_match('/^[a-f0-9]{48}$/', $t) || ($kind !== 'reinit' && $kind !== 'connexion')) return null;
    $st = cx_db()->prepare('SELECT u.id, u.email, u.pass FROM cx_links l JOIN cx_users u ON u.id = l.user_id WHERE l.token = ? AND l.kind = ? AND l.expires > ?');
    $st->execute([hash('sha256', $t), $kind, cx_time()]);
    return $st->fetch() ?: null;
}

/**
 * Demande d'un lien par e-mail : { email, kind: 'reinit' | 'connexion' }.
 * La réponse est la même que le compte existe ou non, pour ne pas révéler les adresses inscrites.
 */
function lien_email(): void {
    $t0 = microtime(true);
    $b = cx_body();
    $email = strtolower(trim((string)($b['email'] ?? '')));
    $kind = ($b['kind'] ?? '') === 'connexion' ? 'connexion' : 'reinit';
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) cx_fail('Adresse e-mail invalide.');
    if (!cx_link_throttle($email)) cx_fail('Trop de demandes. Réessayez dans un quart d\'heure.', 429);
    $base = cx_app_url();
    $st = cx_db()->prepare('SELECT id, email, pass FROM cx_users WHERE email = ?');
    $st->execute([$email]);
    $u = $st->fetch();
    if ($u && !$base) error_log('cercles: adresse du site inconnue, e-mail non envoyé (un administrateur doit ouvrir l\'application une fois)');
    elseif ($u) {
        // Compte jamais activé : un lien de connexion n'aurait pas de sens, on envoie de quoi choisir un mot de passe.
        if (strpos((string)$u['pass'], '!') === 0) $kind = 'reinit';
        $t = cx_link_new((int)$u['id'], $kind);
        $url = $base . '#' . $kind . '=' . $t;
        if ($kind === 'connexion') {
            // Un code à taper en plus du lien : sur iPhone, l'app installée sur l'écran d'accueil ne partage pas sa connexion
            // avec Safari, où s'ouvrent les liens des e-mails.
            $code = cx_code_new((int)$u['id']);
            $subject = "Cercles : votre code de connexion $code";
            $body = "Bonjour,\n\nVotre code de connexion à Cercles : " . substr($code, 0, 3) . ' ' . substr($code, 3) . "\n\nTapez-le dans l'application (valable 15 minutes).\n\nOu ouvrez ce lien pour vous connecter dans ce navigateur (valable 15 minutes, une seule fois) :\n\n$url\n\n";
        } else {
            $subject = 'Choisir un nouveau mot de passe pour Cercles';
            $body = "Bonjour,\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable 1 heure, une seule fois) :\n\n$url\n\n";
        }
        $body .= "Si vous n'avez rien demandé, ignorez ce message : votre compte n'a pas changé.\n";
        if (!cx_mail((string)$u['email'], $subject, $body)) error_log('cercles: envoi de l\'e-mail impossible (mail())');
    }
    // Temps de réponse à peu près constant, que l'adresse soit inscrite ou non.
    $wait = 0.8 - (microtime(true) - $t0);
    if ($wait > 0) usleep((int)($wait * 1e6));
    cx_json(['ok' => true]);
}
/** Code de connexion à 6 chiffres (empreinte en base, liée au compte), remplace le précédent. */
function cx_code_new(int $uid): string {
    $c = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    $db = cx_db();
    $db->prepare('DELETE FROM cx_links WHERE user_id = ? AND kind = ?')->execute([$uid, 'code']);
    $db->prepare('INSERT INTO cx_links (token, user_id, kind, expires) VALUES (?, ?, ?, ?)')->execute([cx_code_hash($uid, $c), $uid, 'code', cx_time(CX_LINK_TTL['code'])]);
    return $c;
}
function cx_code_hash(int $uid, string $c): string { return hash('sha256', "cercles-code:$uid:$c"); }
/**
 * Connexion avec le code reçu par e-mail : { email, code, souvenir }.
 * Au bout de CX_CODE_TRIES erreurs, le code est effacé : il faut en demander un nouveau.
 */
function code(): void {
    $b = cx_body();
    $email = strtolower(trim((string)($b['email'] ?? '')));
    $c = preg_replace('/\D/', '', (string)($b['code'] ?? ''));
    $db = cx_db();
    $db->prepare('DELETE FROM cx_attempts WHERE tried < ?')->execute([cx_time(-900)]);
    $key = 'mc:' . substr(hash('sha256', $email), 0, 40);
    $st = $db->prepare('SELECT COUNT(*) FROM cx_attempts WHERE ip = ?');
    $st->execute([$key]);
    $n = (int)$st->fetchColumn();
    $st = $db->prepare('SELECT id, pass FROM cx_users WHERE email = ?');
    $st->execute([$email]);
    $u = $st->fetch();
    $ok = false;
    if ($u && $n < CX_CODE_TRIES && strlen($c) === 6) {
        $st = $db->prepare('SELECT 1 FROM cx_links WHERE user_id = ? AND kind = ? AND token = ? AND expires > ?');
        $st->execute([(int)$u['id'], 'code', cx_code_hash((int)$u['id'], $c), cx_time()]);
        $ok = (bool)$st->fetchColumn() && strpos((string)$u['pass'], '!') !== 0;
    }
    if (!$ok) {
        $db->prepare('INSERT INTO cx_attempts (ip, tried) VALUES (?, ?)')->execute([$key, cx_time()]);
        if ($u && $n + 1 >= CX_CODE_TRIES) $db->prepare('DELETE FROM cx_links WHERE user_id = ? AND kind = ?')->execute([(int)$u['id'], 'code']);
        usleep(400000);
        cx_fail($n + 1 >= CX_CODE_TRIES ? 'Trop d\'erreurs : demandez un nouveau code.' : 'Code incorrect ou expiré.', $n + 1 >= CX_CODE_TRIES ? 429 : 401);
    }
    $id = (int)$u['id'];
    $db->prepare('DELETE FROM cx_links WHERE user_id = ? AND kind IN (?, ?)')->execute([$id, 'code', 'connexion']);
    $db->prepare('DELETE FROM cx_attempts WHERE ip = ?')->execute([$key]);
    cx_open($id, !empty($b['souvenir']));
    cx_json(['user' => cx_user(), 'contact' => cx_contact()]);
}
/** Ce qu'un lien permet, sans l'utiliser : { email, kind }. */
function lien_info(): void {
    $t = (string)($_GET['t'] ?? '');
    $kind = (string)($_GET['k'] ?? '');
    $u = cx_link_user($t, $kind);
    if (!$u) cx_fail('Ce lien n\'est plus valable (il sert une seule fois et expire vite). Demandez-en un nouveau.', 404);
    cx_json(['email' => $u['email'], 'kind' => $kind]);
}
/** Nouveau mot de passe depuis le lien reçu : { token, password, souvenir }. Les autres appareils mémorisés sont oubliés. */
function reinit(): void {
    $b = cx_body();
    $u = cx_link_user((string)($b['token'] ?? ''), 'reinit');
    if (!$u) cx_fail('Ce lien n\'est plus valable (il sert une seule fois et expire vite). Demandez-en un nouveau.', 404);
    $p = (string)($b['password'] ?? '');
    if (strlen($p) < 10) cx_fail('Le mot de passe doit faire au moins 10 caractères.');
    $db = cx_db();
    $id = (int)$u['id'];
    $db->prepare('UPDATE cx_users SET pass = ?, invite_token = NULL, invite_expires = NULL WHERE id = ?')->execute([password_hash($p, PASSWORD_DEFAULT), $id]);
    $db->prepare('DELETE FROM cx_links WHERE user_id = ?')->execute([$id]);
    cx_remember_revoke($id, false);
    cx_open($id, !empty($b['souvenir']));
    cx_json(['user' => cx_user(), 'contact' => cx_contact()]);
}
/** Connexion sans mot de passe depuis le lien reçu : { token, souvenir }. */
function connexion(): void {
    $b = cx_body();
    $u = cx_link_user((string)($b['token'] ?? ''), 'connexion');
    if (!$u || strpos((string)$u['pass'], '!') === 0) cx_fail('Ce lien n\'est plus valable (il sert une seule fois et expire vite). Demandez-en un nouveau.', 404);
    cx_db()->prepare('DELETE FROM cx_links WHERE user_id = ? AND kind IN (?, ?)')->execute([(int)$u['id'], 'connexion', 'code']);
    cx_open((int)$u['id'], !empty($b['souvenir']));
    cx_json(['user' => cx_user(), 'contact' => cx_contact()]);
}

/** Administrateur : expéditeur des e-mails ; { from, test } pour le changer ou s'envoyer un essai. */
function mail_cfg(array $admin): void {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $b = cx_body();
        if (array_key_exists('from', $b)) {
            $f = strtolower(trim((string)$b['from']));
            if ($f !== '' && !filter_var($f, FILTER_VALIDATE_EMAIL)) cx_fail('Adresse d\'expédition invalide.');
            cx_setting_set('mail_from', $f);
        }
        if (!empty($b['test'])) {
            $ok = cx_mail((string)$admin['email'], 'Cercles : e-mail d\'essai', "Bonjour,\n\nCet e-mail d'essai montre que Cercles peut envoyer des messages (mot de passe oublié, connexion par lien, rappels).\n\nExpéditeur : " . cx_mail_from() . "\nSite : " . (cx_app_url() ?? '?') . "\n");
            if (!$ok) cx_fail('Le serveur a refusé l\'envoi. Vérifiez que l\'adresse d\'expédition existe dans votre espace LWS (rubrique e-mails).', 502);
        }
    }
    cx_json(['from' => cx_mail_from(), 'perso' => cx_setting('mail_from') !== null, 'site' => cx_app_url()]);
}
