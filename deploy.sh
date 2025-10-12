#!/bin/bash

# Скрипт для развертывания Emerald Main на GitHub Pages

echo "🚀 Развертывание Emerald Main на GitHub Pages"
echo "=============================================="

# Проверка наличия Git
if ! command -v git &> /dev/null; then
    echo "❌ Git не установлен. Установите Git и повторите попытку."
    exit 1
fi

# Проверка инициализации Git
if [ ! -d ".git" ]; then
    echo "📦 Инициализация Git репозитория..."
    git init
    git add .
    git commit -m "Initial commit: Emerald Main project"
    echo "✅ Git репозиторий инициализирован"
else
    echo "📝 Обновление репозитория..."
    git add .
    git commit -m "Update: $(date '+%Y-%m-%d %H:%M:%S')"
fi

# Проверка удаленного репозитория
if ! git remote get-url origin &> /dev/null; then
    echo ""
    echo "🔗 Настройка удаленного репозитория..."
    echo "Введите URL вашего GitHub репозитория:"
    echo "Пример: https://github.com/YOUR_USERNAME/emerald-main.git"
    read -p "GitHub URL: " github_url
    
    if [ -z "$github_url" ]; then
        echo "❌ URL не может быть пустым"
        exit 1
    fi
    
    git remote add origin "$github_url"
    echo "✅ Удаленный репозиторий настроен"
fi

# Отправка в GitHub
echo ""
echo "📤 Отправка в GitHub..."
git branch -M main
git push -u origin main

echo ""
echo "✅ Проект успешно отправлен в GitHub!"
echo ""
echo "📋 Следующие шаги:"
echo "1. Перейдите в настройки репозитория GitHub"
echo "2. В разделе 'Settings' → 'Secrets and variables' → 'Actions' добавьте:"
echo "   - VITE_API_URL: URL вашего backend сервера"
echo "   - VITE_ADMIN_KEY: ключ для админ-панели"
echo "3. В разделе 'Settings' → 'Pages' выберите 'GitHub Actions'"
echo "4. Дождитесь выполнения workflow"
echo ""
echo "🌐 Ваш сайт будет доступен по адресу:"
echo "https://YOUR_USERNAME.github.io/emerald-main/"
echo ""
echo "📖 Подробные инструкции в файле DEPLOYMENT.md"
