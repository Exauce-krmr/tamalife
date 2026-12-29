#!/bin/sh
# Script run when the "app" container starts.
set -e
cd /var/www/html

# Folders Leaf writes to (Blade view cache, logs)
mkdir -p storage/framework/views storage/logs
chown -R www-data:www-data storage

# First start: install the PHP dependencies (stored in the "vendor" volume)
if [ ! -f vendor/autoload.php ]; then
    echo ">> Installing Composer dependencies..."
    composer install --no-interaction --prefer-dist
fi

# Upgrade the database structure if needed (never erases data): the migrations of database/migrations/
php leaf db:migrate || echo ">> WARNING: the database update failed, see the message above"

exec apache2-foreground
