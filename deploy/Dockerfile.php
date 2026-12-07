ARG PHP_IMAGE=php:8.3-fpm@sha256:f4156d29d5d5926242b563ae311a493b2718154d3030335564a3078638a9793c
ARG COMPOSER_IMAGE=composer:2@sha256:5b2137f112f939a92788ceb5e55f54859d9dbf467a44037cf7760bdda949f365
ARG WP_CLI_IMAGE=wordpress:cli-php8.3@sha256:a952446de3c7cd9401d75a89c4e73f7123f500d9a3a981a9b72a936b8c390737
FROM ${COMPOSER_IMAGE} AS composer
FROM ${WP_CLI_IMAGE} AS wp_cli
FROM ${PHP_IMAGE}

RUN apt-get update && apt-get install -y --no-install-recommends \
      libpng-dev libjpeg-dev libfreetype6-dev libzip-dev libicu-dev unzip \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" gd zip intl mysqli pdo_mysql exif \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer /usr/bin/composer /usr/bin/composer
COPY --from=wp_cli /usr/local/bin/wp /usr/local/bin/wp

WORKDIR /srv/app
COPY app/composer.json app/composer.lock ./
COPY packages/ /srv/packages/
RUN COMPOSER_ALLOW_SUPERUSER=1 composer validate --no-check-publish \
    && COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --no-interaction --prefer-dist
COPY app/ ./
COPY sites/ /srv/sites/
COPY deploy/php/uploads.ini /usr/local/etc/php/conf.d/99-uploads.ini
COPY ops/init-site.sh ops/init-site.php /srv/ops/
RUN install -d -o www-data -g www-data /srv/app/web/app/uploads /srv/private
