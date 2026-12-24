<?php
// Outils communs de l'API Cercles : configuration, base de données, session, réponses JSON.
// Compatible PHP 7.4 et plus.

declare(strict_types=1);
error_reporting(E_ALL);
ini_set('display_errors', '0');

const CX_COLLS = ['cercles', 'personnes', 'evenements', 'liens'];
const CX_MAX_FILE = 25 * 1024 * 1024;
const CX_QUOTA = 500 * 1024 * 1024;   // pièces jointes par compte
const CX_SCHEMA = 5;
const CX_IDLE = 4 * 3600;             // déconnexion après 4 h sans activité
const CX_MAX_SESSION = 7 * 86400;     // et au plus tard 7 jours après la connexion
const CX_INVITE_KEEP = 180 * 86400;   // invitation jamais acceptée : compte supprimé 6 mois après
const CX_REMEMBER = 30 * 86400;       // « Se souvenir de moi » : 30 jours après la dernière visite
/** Fichier à déposer soi-même par FTP dans api/ pour autoriser install.php (jamais publié par GitHub). */
const CX_INSTALL_KEY = 'AUTORISER-INSTALLATION';

function cx_json($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function cx_fail(string $msg, int $code = 400): void { cx_json(['erreur' => $msg], $code); }

function cx_config_path(): string { return __DIR__ . '/config.php'; }
function cx_installed(): bool { return is_file(cx_config_path()); }

/** Chaîne de connexion PDO : MySQL / MariaDB ou PostgreSQL. */
function cx_dsn(array $c): string {
    $drv = ($c['driver'] ?? 'mysql') === 'pgsql' ? 'pgsql' : 'mysql';
    $port = !empty($c['port']) ? ';port=' . (int)$c['port'] : '';
    return $drv === 'pgsql'
        ? "pgsql:host={$c['host']}{$port};dbname={$c['name']}"
        : "mysql:host={$c['host']}{$port};dbname={$c['name']};charset=utf8mb4";
}
/** Pilote PostgreSQL disponible : 'pdo' (pdo_pgsql), 'natif' (extension pgsql) ou ''. */
function cx_pg_mode(): string {
    if (in_array('pgsql', PDO::getAvailableDrivers(), true) && !getenv('CERCLES_PG_NATIF')) return 'pdo';
    return function_exists('pg_connect') ? 'natif' : '';
}
/** @return PDO|CxPg */
function cx_connect(array $c) {
    $pg = ($c['driver'] ?? 'mysql') === 'pgsql';
    if ($pg && cx_pg_mode() === 'natif') return new CxPg($c);
    $pdo = new PDO(cx_dsn($c), $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 8,
    ]);
    if ($pg) $pdo->exec("SET client_encoding TO 'UTF8'");
    return $pdo;
}

/**
 * PostgreSQL par l'extension pgsql classique, quand l'hébergeur ne fournit pas pdo_pgsql.
 * Imite la petite partie de PDO dont l'API a besoin (prepare, execute, fetch…).
 */
class CxPg {
    private $cx;
    public function __construct(array $c) {
        $q = fn($v) => "'" . str_replace(['\\', "'"], ['\\\\', "\\'"], (string)$v) . "'";
        $dsn = 'host=' . $q($c['host']) . (!empty($c['port']) ? ' port=' . (int)$c['port'] : '') . ' dbname=' . $q($c['name']) . ' user=' . $q($c['user']) . ' password=' . $q($c['pass']) . " connect_timeout=8 options='--client_encoding=UTF8'";
        $this->cx = @pg_connect($dsn, PGSQL_CONNECT_FORCE_NEW);
        if (!$this->cx) throw new PDOException('Connexion PostgreSQL impossible.');
    }
    public function prepare(string $sql): CxPgStmt { return new CxPgStmt($this->cx, $sql); }
    public function query(string $sql): CxPgStmt { $st = $this->prepare($sql); $st->execute(); return $st; }
    public function exec(string $sql): int { return $this->query($sql)->rowCount(); }
    public function beginTransaction(): bool { $this->exec('BEGIN'); return true; }
    public function commit(): bool { $this->exec('COMMIT'); return true; }
    public function rollBack(): bool { $this->exec('ROLLBACK'); return true; }
    public function lastInsertId() { return $this->query('SELECT LASTVAL()')->fetchColumn(); }
}
class CxPgStmt implements IteratorAggregate {
    private $cx; private $sql; private $res = null;
    public function __construct($cx, string $sql) {
        $this->cx = $cx;
        // Les ? deviennent $1, $2… (hors des chaînes entre apostrophes).
        $n = 0; $out = ''; $in = false;
        for ($i = 0, $l = strlen($sql); $i < $l; $i++) {
            $ch = $sql[$i];
            if ($ch === "'") $in = !$in;
            $out .= (!$in && $ch === '?') ? '$' . (++$n) : $ch;
        }
        $this->sql = $out;
    }
    public function execute(array $params = []): bool {
        $params = array_map(fn($v) => is_bool($v) ? ($v ? 't' : 'f') : $v, array_values($params));
        $this->res = @pg_query_params($this->cx, $this->sql, $params);
        if ($this->res === false) throw new PDOException('PostgreSQL : ' . pg_last_error($this->cx));
        return true;
    }
    public function fetch() { $r = $this->res ? pg_fetch_assoc($this->res) : false; return $r === null ? false : $r; }
    public function fetchColumn() { $r = $this->res ? pg_fetch_row($this->res) : false; return $r ? $r[0] : false; }
    public function fetchAll($mode = null): array {
        if (!$this->res) return [];
        if ($mode === PDO::FETCH_COLUMN) return pg_fetch_all_columns($this->res, 0) ?: [];
        return pg_fetch_all($this->res) ?: [];
    }
    public function rowCount(): int { return $this->res ? pg_affected_rows($this->res) : 0; }
    public function getIterator(): Iterator { return new ArrayIterator($this->fetchAll()); }
}

/** @return PDO|CxPg */
function cx_db() {
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = require cx_config_path();
    $pdo = cx_connect($c);
    // Mise à jour des tables après une nouvelle version (une seule fois par version).
    $mark = cx_data_dir() . '/.schema-' . CX_SCHEMA;
    if (!is_file($mark)) { foreach (cx_schema(cx_pg()) as $sql) $pdo->exec($sql); @touch($mark); }
    return $pdo;
}
function cx_pg(): bool { return cx_db_driver() === 'pgsql'; }
function cx_db_driver(): string {
    static $d = null;
    if ($d === null) { $c = require cx_config_path(); $d = ($c['driver'] ?? 'mysql') === 'pgsql' ? 'pgsql' : 'mysql'; }
    return $d;
}
/** Heure au format SQL, calculée en PHP pour rester identique sur les deux bases. */
function cx_time(int $offset = 0): string { return date('Y-m-d H:i:s', time() + $offset); }
/** INSERT … qui met à jour la ligne si la clé existe déjà (syntaxe MySQL ou PostgreSQL). */
function cx_upsert(string $table, array $cols, array $keys): string {
    $sql = "INSERT INTO $table (" . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')';
    $upd = array_values(array_diff($cols, $keys));
    if (cx_pg()) return $sql . ' ON CONFLICT (' . implode(', ', $keys) . ') DO UPDATE SET ' . implode(', ', array_map(fn($c) => "$c = EXCLUDED.$c", $upd));
    return $sql . ' ON DUPLICATE KEY UPDATE ' . implode(', ', array_map(fn($c) => "$c = VALUES($c)", $upd));
}
/** Préférences du compte : masques, rejets, ignores (données de l'application) et skin (affichage). */
function cx_prefs(int $uid): array {
    $st = cx_db()->prepare('SELECT data FROM cx_prefs WHERE user_id = ?');
    $st->execute([$uid]);
    return json_decode((string)($st->fetchColumn() ?: '{}'), true) ?: [];
}
function cx_data_dir(): string { return __DIR__ . '/data'; }

function cx_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}
function cx_cookie_params(): array {
    return ['lifetime' => 0, 'path' => '/', 'secure' => cx_https(), 'httponly' => true, 'samesite' => 'Strict'];
}
function cx_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode', '1');   // refuse un identifiant de session inventé
    ini_set('session.use_only_cookies', '1');
    // Sessions rangées dans api/data/sessions (fermé au web) : chez un hébergeur mutualisé, le dossier commun est vidé
    // au bout de 24 min d'inactivité par défaut, ce qui déconnectait bien avant les 4 h prévues.
    $dir = cx_data_dir() . '/sessions';
    if (is_dir($dir) || @mkdir($dir, 0700, true)) ini_set('session.save_path', $dir);
    ini_set('session.gc_maxlifetime', (string)CX_IDLE);
    session_name('cercles_sid');
    session_set_cookie_params(cx_cookie_params());
    session_start();
    // Session trop ancienne ou inactive depuis trop longtemps : elle est fermée.
    $now = time();
    if (!empty($_SESSION['uid']) && ($now - (int)($_SESSION['seen'] ?? 0) > CX_IDLE || $now - (int)($_SESSION['since'] ?? 0) > CX_MAX_SESSION)) {
        $_SESSION = [];
        session_regenerate_id(true);
    }
    if (!empty($_SESSION['uid'])) $_SESSION['seen'] = $now;
}
/** Ouvre la session de l'utilisateur (nouvel identifiant, contre la fixation de session). */
function cx_login_session(int $uid): void {
    cx_session();
    session_regenerate_id(true);
    $_SESSION = ['uid' => $uid, 'since' => time(), 'seen' => time()];
}
/** Ferme la session et efface le cookie. */
function cx_logout_session(): void {
    cx_session();
    $_SESSION = [];
    session_destroy();
    $c = cx_cookie_params();
    unset($c['lifetime']);
    setcookie('cercles_sid', '', ['expires' => time() - 3600] + $c);
}
/** Les requêtes qui modifient doivent venir de l'application (en-tête impossible à poser depuis un autre site sans autorisation). */
function cx_require_app_header(): void {
    if (($_SERVER['HTTP_X_CERCLES'] ?? '') !== '1') cx_fail('Requête refusée.', 403);
}
function cx_user(): ?array {
    cx_session();
    // Pas de session ouverte : l'appareil a peut-être été mémorisé (« Se souvenir de moi », voir acces.php).
    if (empty($_SESSION['uid']) && function_exists('cx_remember_restore')) cx_remember_restore();
    if (empty($_SESSION['uid'])) return null;
    $st = cx_db()->prepare('SELECT id, email, role, personne_id FROM cx_users WHERE id = ?');
    $st->execute([$_SESSION['uid']]);
    $u = $st->fetch();
    if (!$u) return null;
    $u['id'] = (int)$u['id'];
    return $u;
}
function cx_require_user(): array {
    $u = cx_user();
    if (!$u) cx_fail('Connexion requise.', 401);
    return $u;
}
function cx_body(): array {
    $raw = file_get_contents('php://input') ?: '';
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}
function cx_valid_id($id): bool { return is_string($id) && preg_match('/^[A-Za-z0-9_~-]{1,40}$/', $id) === 1; }

/** Tables de l'application (préfixe cx_ pour cohabiter avec d'autres sites dans la même base). */
function cx_schema(bool $pg): array {
    $id = $pg ? 'SERIAL PRIMARY KEY' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $text = $pg ? 'TEXT' : 'MEDIUMTEXT';
    $ts = $pg ? 'TIMESTAMP' : 'DATETIME';
    $end = $pg ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    $sql = [
        "CREATE TABLE IF NOT EXISTS cx_users (
            id $id,
            email VARCHAR(190) NOT NULL UNIQUE,
            pass VARCHAR(255) NOT NULL,
            role VARCHAR(10) NOT NULL DEFAULT 'user',
            personne_id VARCHAR(40) NULL,
            invite_token CHAR(64) NULL,
            invite_expires $ts NULL,
            created $ts NOT NULL
        )$end",
        "CREATE TABLE IF NOT EXISTS cx_items (
            owner_id INT NOT NULL,
            coll VARCHAR(20) NOT NULL,
            id VARCHAR(40) NOT NULL,
            data $text NOT NULL,
            updated $ts NOT NULL,
            PRIMARY KEY (owner_id, coll, id)
        )$end",
        "CREATE TABLE IF NOT EXISTS cx_prefs (
            user_id INT PRIMARY KEY,
            data $text NOT NULL
        )$end",
        "CREATE TABLE IF NOT EXISTS cx_files (
            owner_id INT NOT NULL,
            id VARCHAR(40) NOT NULL,
            nom VARCHAR(255) NOT NULL,
            type VARCHAR(100) NOT NULL,
            taille INT NOT NULL,
            path VARCHAR(80) NOT NULL,
            PRIMARY KEY (owner_id, id)
        )$end",
        "CREATE TABLE IF NOT EXISTS cx_shares (
            owner_id INT NOT NULL,
            cercle_id VARCHAR(40) NOT NULL,
            user_id INT NOT NULL,
            droit VARCHAR(10) NOT NULL DEFAULT 'lire',
            PRIMARY KEY (owner_id, cercle_id, user_id)
        )$end",
        "CREATE TABLE IF NOT EXISTS cx_attempts (
            ip VARCHAR(45) NOT NULL,
            tried $ts NOT NULL
        )$end",
        // Historique des modifications (avant / après), gardé 90 jours.
        "CREATE TABLE IF NOT EXISTS cx_hist (
            id $id,
            owner_id INT NOT NULL,
            user_id INT NOT NULL,
            coll VARCHAR(20) NOT NULL,
            item_id VARCHAR(40) NOT NULL,
            action VARCHAR(16) NOT NULL,
            avant $text NULL,
            apres $text NULL,
            quand $ts NOT NULL" . ($pg ? '' : ',
            INDEX cx_hist_owner (owner_id, id)') . "
        )$end",
        // Réglages de rappels : jeton d'abonnement iCal, e-mail hebdomadaire.
        "CREATE TABLE IF NOT EXISTS cx_tokens (
            user_id INT NOT NULL,
            kind VARCHAR(10) NOT NULL,
            token VARCHAR(64) NOT NULL,
            PRIMARY KEY (user_id, kind)
        )$end",
        // Appareils mémorisés (« Se souvenir de moi ») : seule l'empreinte du jeton est gardée.
        "CREATE TABLE IF NOT EXISTS cx_remember (
            selector CHAR(24) PRIMARY KEY,
            user_id INT NOT NULL,
            hash CHAR(64) NOT NULL,
            prev CHAR(64) NULL,
            rotated $ts NULL,
            expires $ts NOT NULL,
            created $ts NOT NULL,
            appareil VARCHAR(60) NOT NULL DEFAULT ''
        )$end",
        // Liens envoyés par e-mail (nouveau mot de passe, connexion sans mot de passe) : à usage unique, empreinte seulement.
        "CREATE TABLE IF NOT EXISTS cx_links (
            token CHAR(64) PRIMARY KEY,
            user_id INT NOT NULL,
            kind VARCHAR(10) NOT NULL,
            expires $ts NOT NULL
        )$end",
        // Réglages du serveur (adresse d'expédition des e-mails, adresse du site).
        "CREATE TABLE IF NOT EXISTS cx_settings (
            k VARCHAR(40) PRIMARY KEY,
            v VARCHAR(255) NOT NULL
        )$end",
    ];
    // Index à part (PostgreSQL n'accepte pas INDEX dans CREATE TABLE ; MariaDB accepte IF NOT EXISTS ici).
    $sql[] = 'CREATE INDEX IF NOT EXISTS cx_shares_user ON cx_shares (user_id)';
    $sql[] = 'CREATE INDEX IF NOT EXISTS cx_attempts_ip ON cx_attempts (ip, tried)';
    $sql[] = 'CREATE INDEX IF NOT EXISTS cx_hist_owner ON cx_hist (owner_id, id)';
    if (!$pg) array_splice($sql, -3); // MySQL 5.7/8 ne connaît pas CREATE INDEX IF NOT EXISTS : on s'en passe.
    return $sql;
}

/**
 * Ce que les autres utilisateurs partagent avec $me.
 * Renvoie [ ownerId => [ 'email' => ..., 'cercles' => [id => bool écriture], 'items' => [coll => [id => [obj, bool écriture]]] ] ].
 * Un cercle partagé donne accès : au cercle, à ses personnes, aux évènements de ce cercle, aux liens entre ces personnes.
 */
function cx_shared_view(int $me): array {
    $db = cx_db();
    $st = $db->prepare('SELECT s.owner_id, s.cercle_id, s.droit, u.email FROM cx_shares s JOIN cx_users u ON u.id = s.owner_id WHERE s.user_id = ?');
    $st->execute([$me]);
    $view = [];
    foreach ($st as $r) {
        $o = (int)$r['owner_id'];
        $view[$o] ??= ['email' => $r['email'], 'cercles' => [], 'items' => []];
        $view[$o]['cercles'][$r['cercle_id']] = $r['droit'] === 'modifier';
    }
    $it = $db->prepare('SELECT coll, id, data FROM cx_items WHERE owner_id = ?');
    foreach ($view as $o => &$v) {
        $it->execute([$o]);
        $all = ['cercles' => [], 'personnes' => [], 'evenements' => [], 'liens' => []];
        foreach ($it as $r) if (isset($all[$r['coll']])) $all[$r['coll']][$r['id']] = json_decode($r['data'], true);
        // Un cercle partagé l'est avec tous ses sous-cercles (même droit, le plus fort l'emporte).
        $kids = [];
        foreach ($all['cercles'] as $id => $c) { $p = (string)($c['parent'] ?? ''); if ($p !== '' && $p !== (string)$id) $kids[$p][] = (string)$id; }
        $C = $v['cercles'];
        $todo = array_keys($C);
        while ($todo) {
            $id = (string)array_pop($todo);
            foreach ($kids[$id] ?? [] as $k) if (!isset($C[$k]) || (!$C[$k] && $C[$id])) { $C[$k] = $C[$id]; $todo[] = $k; }
        }
        $v['cercles'] = $C;
        $items = ['cercles' => [], 'personnes' => [], 'evenements' => [], 'liens' => []];
        foreach ($all['cercles'] as $id => $c) if (isset($C[$id])) $items['cercles'][$id] = [$c, $C[$id]];
        foreach ($all['personnes'] as $id => $p) {
            $in = array_values(array_intersect(array_map('strval', (array)($p['cercles'] ?? [])), array_keys($C)));
            if ($in) $items['personnes'][$id] = [$p, (bool)array_filter($in, fn($c) => $C[$c])];
        }
        foreach ($all['evenements'] as $id => $e) {
            $c = (string)($e['cercle'] ?? '');
            if ($c !== '' && isset($C[$c])) $items['evenements'][$id] = [$e, $C[$c]];
        }
        $P = $items['personnes'];
        foreach ($all['liens'] as $id => $l) {
            $a = (string)($l['a'] ?? ''); $b = (string)($l['b'] ?? '');
            if (isset($P[$a], $P[$b])) $items['liens'][$id] = [$l, $P[$a][1] && $P[$b][1]];
        }
        $v['items'] = $items;
    }
    return $view;
}
/**
 * Version d'un objet partagé telle que l'invité la reçoit : on retire toute référence à ce qui n'est pas partagé
 * (autres cercles d'une personne, conjoints et participants hors des cercles partagés).
 */
function cx_shared_mask(array $v, string $coll, array $o): array {
    $C = $v['cercles']; $P = $v['items']['personnes'];
    if ($coll === 'personnes') {
        $o['cercles'] = array_values(array_filter((array)($o['cercles'] ?? []), fn($c) => isset($C[(string)$c])));
        $o['dates'] = array_values(array_filter((array)($o['dates'] ?? []), fn($d) => is_array($d) && (($d['avec'] ?? '') === '' || isset($P[(string)$d['avec']]))));
    } elseif ($coll === 'cercles') {
        if (!isset($C[(string)($o['parent'] ?? '')])) $o['parent'] = '';
    } elseif ($coll === 'evenements') {
        $o['participants'] = array_values(array_filter((array)($o['participants'] ?? []), fn($id) => isset($P[(string)$id])));
    }
    return $o;
}
/** Remet dans la version envoyée par l'invité ce qu'on lui avait masqué, à partir de la version du propriétaire. */
function cx_shared_unmask(array $v, string $coll, array $new, ?array $old): array {
    if (!$old) return $new;
    $C = $v['cercles']; $P = $v['items']['personnes'];
    if ($coll === 'personnes') {
        $hid = array_values(array_filter((array)($old['cercles'] ?? []), fn($c) => !isset($C[(string)$c])));
        $new['cercles'] = array_values(array_unique(array_merge(array_map('strval', (array)($new['cercles'] ?? [])), array_map('strval', $hid))));
        $ids = array_column(array_filter((array)($new['dates'] ?? []), 'is_array'), 'id');
        foreach ((array)($old['dates'] ?? []) as $d) {
            if (is_array($d) && ($d['avec'] ?? '') !== '' && !isset($P[(string)$d['avec']]) && !in_array($d['id'] ?? null, $ids, true)) $new['dates'][] = $d;
        }
    } elseif ($coll === 'cercles') {
        $po = (string)($old['parent'] ?? '');
        if ((string)($new['parent'] ?? '') === '' && $po !== '' && !isset($C[$po])) $new['parent'] = $po;
    } elseif ($coll === 'evenements') {
        $hid = array_values(array_filter((array)($old['participants'] ?? []), fn($id) => !isset($P[(string)$id])));
        $new['participants'] = array_values(array_unique(array_merge(array_map('strval', (array)($new['participants'] ?? [])), array_map('strval', $hid))));
    }
    return $new;
}
/** Un objet nouveau ou modifié qu'un invité veut enregistrer chez le propriétaire reste-t-il dans ce qu'il peut modifier ? */
function cx_shared_can_write(array $v, string $coll, array $o): bool {
    $C = $v['cercles'];
    switch ($coll) {
        case 'cercles': return !empty($C[$o['id']]) && isset($v['items']['cercles'][$o['id']]);
        case 'personnes': foreach ((array)($o['cercles'] ?? []) as $c) if (!empty($C[(string)$c])) return true; return false;
        case 'evenements': return !empty($C[(string)($o['cercle'] ?? '')]);
        case 'liens':
            $P = $v['items']['personnes'];
            $a = (string)($o['a'] ?? ''); $b = (string)($o['b'] ?? '');
            return isset($P[$a], $P[$b]) && $P[$a][1] && $P[$b][1];
    }
    return false;
}
/** Cercles d'une personne que l'invité ne peut pas modifier (non partagés avec lui, ou en lecture seule). */
function cx_shared_locked(array $v, array $p): array {
    $out = [];
    foreach ((array)($p['cercles'] ?? []) as $c) if (empty($v['cercles'][(string)$c])) $out[] = (string)$c;
    $out = array_values(array_unique($out));
    sort($out);
    return $out;
}
/**
 * Un invité modifie un objet existant du propriétaire : la nouvelle version doit rester dans son périmètre
 * et ne pas toucher à ce qui ne lui est pas partagé (appartenance aux autres cercles, rattachement d'un cercle).
 */
function cx_shared_update_ok(array $v, string $coll, array $old, array $new): bool {
    if (!cx_shared_can_write($v, $coll, $new)) return false;
    if ($coll === 'personnes') return cx_shared_locked($v, $old) === cx_shared_locked($v, $new);
    if ($coll === 'cercles') {
        $po = (string)($old['parent'] ?? ''); $pn = (string)($new['parent'] ?? '');
        return $po === $pn || ($pn !== '' && !empty($v['cercles'][$pn]));
    }
    return true;
}
/** Un invité peut-il supprimer cet objet du propriétaire ? Jamais un cercle, ni une personne présente dans d'autres cercles. */
function cx_shared_delete_ok(array $v, string $coll, array $old): bool {
    if ($coll === 'cercles') return false;
    if ($coll === 'personnes') return cx_shared_locked($v, $old) === [];
    return true;
}
/** Le fichier $id du propriétaire est-il joint à un évènement, ou un portrait d'une personne, que l'invité peut modifier ? */
function cx_shared_file_writable(array $v, string $id): bool {
    foreach ($v['items']['evenements'] ?? [] as [$e, $w]) {
        if (!$w) continue;
        foreach ((array)($e['fichiers'] ?? []) as $x) if (($x['id'] ?? '') === $id) return true;
    }
    foreach ($v['items']['personnes'] ?? [] as [$p, $w]) {
        if (!$w) continue;
        foreach ((array)($p['portraits'] ?? []) as $x) if (($x['id'] ?? '') === $id) return true;
    }
    return false;
}

/** Supprime un compte et tout ce qui lui appartient (données, pièces jointes, partages). */
function cx_delete_account(int $id): void {
    $db = cx_db();
    $f = $db->prepare('SELECT path FROM cx_files WHERE owner_id = ?');
    $f->execute([$id]);
    $paths = $f->fetchAll(PDO::FETCH_COLUMN);
    $db->beginTransaction();
    foreach (['DELETE FROM cx_files WHERE owner_id = ?', 'DELETE FROM cx_items WHERE owner_id = ?', 'DELETE FROM cx_prefs WHERE user_id = ?', 'DELETE FROM cx_shares WHERE owner_id = ? OR user_id = ?', 'DELETE FROM cx_hist WHERE owner_id = ?', 'DELETE FROM cx_tokens WHERE user_id = ?', 'DELETE FROM cx_remember WHERE user_id = ?', 'DELETE FROM cx_links WHERE user_id = ?', 'DELETE FROM cx_users WHERE id = ?'] as $sql) {
        $db->prepare($sql)->execute(substr_count($sql, '?') === 2 ? [$id, $id] : [$id]);
    }
    $db->commit();
    foreach ($paths as $p) @unlink(cx_data_dir() . "/$p");
    // Sauvegardes automatiques du compte.
    $dir = cx_data_dir() . "/sauvegardes/u$id";
    foreach (glob("$dir/*") ?: [] as $f) @unlink($f);
    @rmdir($dir);
}

/**
 * Mot de passe d'un compte invité qui n'a jamais été activé : commence par « ! », ce qui ne correspond à aucun mot de passe.
 * Il permet de reconnaître les invitations jamais acceptées, pour les effacer au bout de CX_INVITE_KEEP.
 */
function cx_unusable_pass(): string { return '!' . bin2hex(random_bytes(16)); }
/** Ménage (durées de conservation) : invitations jamais acceptées trop anciennes, liens expirés. */
function cx_cleanup(): void {
    $db = cx_db();
    $st = $db->prepare("SELECT id FROM cx_users WHERE pass LIKE '!%' AND role = 'user' AND created < ? AND (invite_expires IS NULL OR invite_expires < ?)");
    $st->execute([cx_time(-CX_INVITE_KEEP), cx_time()]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) cx_delete_account((int)$id);
    $db->prepare("UPDATE cx_users SET invite_token = NULL, invite_expires = NULL WHERE invite_token IS NOT NULL AND invite_expires < ? AND pass NOT LIKE '!%'")->execute([cx_time()]);
    $db->prepare('DELETE FROM cx_remember WHERE expires < ?')->execute([cx_time()]);
    $db->prepare('DELETE FROM cx_links WHERE expires < ?')->execute([cx_time()]);
}
