#!/usr/bin/env node

const database = require('../config/database');

async function runMigrations() {
  try {
    console.log('🔄 Running database migrations...');
    
    await database.connect();
    await database.runMigrations();
    
    console.log('✅ Migrations completed successfully');
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  runMigrations();
}

module.exports = runMigrations;