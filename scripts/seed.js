#!/usr/bin/env node

const User = require('../models/User');
const Ad = require('../models/Ad');
const database = require('../config/database');

async function seedDatabase() {
  try {
    console.log('🌱 Seeding database with test data...');
    
    await database.connect();
    await database.runMigrations();

    // Create test users
    const client = await User.create({
      telegram_user_id: 123456789,
      username: 'testclient',
      first_name: 'Test Client',
      role: 'client',
      verified: true,
      phone: '+7123456789'
    });

    const requester = await User.create({
      telegram_user_id: 987654321,
      username: 'testrequester',
      first_name: 'Test Requester',
      role: 'requester',
      verified: true,
      phone: '+7987654321'
    });

    console.log('✅ Created test users');

    // Create test ads
    const serviceAd = await Ad.create({
      creator_id: client.id,
      title: 'Веб-разработка под ключ',
      description: 'Создаю современные веб-сайты и приложения. Опыт работы 5+ лет. Использую React, Node.js, PostgreSQL.',
      type: 'service_offer',
      price_from: 50000,
      price_to: 200000,
      tags: 'веб-разработка, react, nodejs',
      districts: 'ЦАО, САО, СВАО',
      status: 'published'
    });

    const taskAd = await Ad.create({
      creator_id: requester.id,
      title: 'Нужен дизайнер для мобильного приложения',
      description: 'Ищу опытного UI/UX дизайнера для создания дизайна мобильного приложения. Проект на 2-3 недели.',
      type: 'task_request',
      price_from: 30000,
      price_to: 80000,
      tags: 'дизайн, ui/ux, мобильное приложение',
      districts: 'Вся Москва',
      status: 'published'
    });

    console.log('✅ Created test ads');

    console.log(`
🎉 Database seeded successfully!

Test accounts:
👤 Client: @testclient (ID: 123456789)
👤 Requester: @testrequester (ID: 987654321)

Test ads:
📝 Service: "${serviceAd.title}" (ID: ${serviceAd.id})
📝 Task: "${taskAd.title}" (ID: ${taskAd.id})

You can now test the bot with these accounts.
    `);

    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  seedDatabase();
}

module.exports = seedDatabase;