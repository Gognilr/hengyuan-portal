# 集团多站平台 · 应用镜像（一份代码，三站共用；站点差异靠环境变量与 sites/ 配置注入）
# 构建上下文为项目根目录：docker build -f deploy/Dockerfile.php .
FROM php:8.3-fpm

RUN apt-get update && apt-get install -y --no-install-recommends \
      libpng-dev libjpeg-dev libfreetype6-dev libzip-dev libicu-dev unzip git \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" gd zip intl mysqli pdo_mysql exif \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /srv/app
COPY app/composer.json app/composer.lock* ./
# group-core / group-theme 以本地 path 包形式被 app/composer.json 引用（见 packages/）
COPY packages/ /srv/packages/
RUN composer install --no-dev --no-interaction --prefer-dist || \
    composer update --no-dev --no-interaction --prefer-dist
COPY app/ ./
RUN chown -R www-data:www-data /srv/app/web/app/uploads 2>/dev/null || true
