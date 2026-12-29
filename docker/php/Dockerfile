# ============================================================
# Image of the "app" service: PHP + Apache + Composer
# ============================================================
FROM php:8.5-apache

# Tools needed by Composer (git, unzip)
RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip \
    && rm -rf /var/lib/apt/lists/*

# PHP extensions: PDO + MySQL/MariaDB driver
RUN docker-php-ext-install pdo pdo_mysql

# Apache: URL rewriting (Leaf sends every request to public/index.php)
RUN a2enmod rewrite
COPY docker/php/vhost.conf /etc/apache2/sites-available/000-default.conf

# Composer (copied from the official image)
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
ENV COMPOSER_ALLOW_SUPERUSER=1

# PHP development settings
COPY docker/php/php.ini /usr/local/etc/php/conf.d/tamalife.ini

# Start script (installs dependencies if needed then starts Apache)
COPY docker/php/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

WORKDIR /var/www/html
ENTRYPOINT ["entrypoint.sh"]
