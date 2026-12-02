-- 每站独立库 + 独立最小权限账号（07 工程设计）。密码为本地测试占位，正式环境改用 secrets 注入。
CREATE DATABASE IF NOT EXISTS wp_hytcl  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS wp_verify CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'wp_hytcl'@'%'  IDENTIFIED BY 'local_hytcl_pw';
CREATE USER IF NOT EXISTS 'wp_verify'@'%' IDENTIFIED BY 'local_verify_pw';
GRANT ALL PRIVILEGES ON wp_hytcl.*  TO 'wp_hytcl'@'%';
GRANT ALL PRIVILEGES ON wp_verify.* TO 'wp_verify'@'%';
FLUSH PRIVILEGES;
