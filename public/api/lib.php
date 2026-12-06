<?php
// Outils communs de l'API Cercles : configuration, base de données, session, réponses JSON.
// Compatible PHP 7.4 et plus.

declare(strict_types=1);
error_reporting(E_ALL);
ini_set('display_errors', '0');

const CX_COLLS = ['cercles', 'personnes', 'evenements', 'liens'];
const CX_MAX_FILE = 25 * 1024 * 1024;

function cx_json($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function cx_fail(string $msg, int $code = 400): void { cx_json(['erreur' => $msg], $code); }

function cx_config_path(): string { return __DIR__ . '/config.php'; }
function cx_installed(): bool { return is_file(cx_config_path()); }

function cx_db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = require cx_config_path();
    $pdo = new PDO("mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}
function cx_data_dir(): string { return __DIR__ . '/data'; }

function cx_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}
function cx_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    session_name('cercles_sid');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => cx_https(), 'httponly' => true, 'samesite' => 'Strict']);
    session_start();
}
/** Les requêtes qui modifient doivent venir de l'application (en-tête impossible à poser depuis un autre site sans autorisation). */
function cx_require_app_header(): void {
    if (($_SERVER['HTTP_X_CERCLES'] ?? '') !== '1') cx_fail('Requête refusée.', 403);
}
function cx_user(): ?array {
    cx_session();
    if (empty($_SESSION['uid'])) return null;
    $st = cx_db()->prepare('SELECT id, email, role, personne_id FROM cx_users WHERE id = ?');
    $st->execute([$_SESSION['uid']]);
    $u = $st->fetch();
    return $u ?: null;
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
function cx_schema(): array {
    return [
        "CREATE TABLE IF NOT EXISTS cx_users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            email VARCHAR(190) NOT NULL UNIQUE,
            pass VARCHAR(255) NOT NULL,
            role VARCHAR(10) NOT NULL DEFAULT 'user',
            personne_id VARCHAR(40) NULL,
            invite_token CHAR(64) NULL,
            invite_expires DATETIME NULL,
            created DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS cx_items (
            owner_id INT NOT NULL,
            coll VARCHAR(20) NOT NULL,
            id VARCHAR(40) NOT NULL,
            data MEDIUMTEXT NOT NULL,
            updated DATETIME NOT NULL,
            PRIMARY KEY (owner_id, coll, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS cx_prefs (
            user_id INT PRIMARY KEY,
            data MEDIUMTEXT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS cx_files (
            owner_id INT NOT NULL,
            id VARCHAR(40) NOT NULL,
            nom VARCHAR(255) NOT NULL,
            type VARCHAR(100) NOT NULL,
            taille INT NOT NULL,
            path VARCHAR(80) NOT NULL,
            PRIMARY KEY (owner_id, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS cx_attempts (
            ip VARCHAR(45) NOT NULL,
            at DATETIME NOT NULL,
            INDEX (ip, at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ];
}
