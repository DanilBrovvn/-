const User = require('../models/User');
const Ad = require('../models/Ad');
const Payment = require('../models/Payment');
const ChatSession = require('../models/ChatSession');
const database = require('../config/database');

describe('Database Models', () => {
  beforeAll(async () => {
    await database.connect();
    await database.runMigrations();
  });

  afterAll(async () => {
    await database.close();
  });

  beforeEach(async () => {
    // Clean up tables before each test
    await database.run('DELETE FROM chat_messages');
    await database.run('DELETE FROM chat_sessions');
    await database.run('DELETE FROM payments');
    await database.run('DELETE FROM ads');
    await database.run('DELETE FROM users');
  });

  describe('User Model', () => {
    test('should create a new user', async () => {
      const userData = {
        telegram_user_id: 123456789,
        username: 'testuser',
        first_name: 'Test',
        role: 'client'
      };

      const user = await User.create(userData);

      expect(user).toBeDefined();
      expect(user.telegram_user_id).toBe(123456789);
      expect(user.role).toBe('client');
      expect(user.verified).toBe(false);
    });

    test('should find user by telegram ID', async () => {
      const userData = {
        telegram_user_id: 987654321,
        username: 'findme',
        first_name: 'Find',
        role: 'requester'
      };

      await User.create(userData);
      const foundUser = await User.findByTelegramId(987654321);

      expect(foundUser).toBeDefined();
      expect(foundUser.username).toBe('findme');
    });

    test('should update user data', async () => {
      const user = await User.create({
        telegram_user_id: 111111111,
        username: 'updateme',
        first_name: 'Update',
        role: 'client'
      });

      await user.update({ verified: true, phone: '+7123456789' });

      expect(user.verified).toBe(true);
      expect(user.phone).toBe('+7123456789');
    });

    test('should update user balance', async () => {
      const user = await User.create({
        telegram_user_id: 222222222,
        username: 'balance',
        first_name: 'Balance',
        role: 'client'
      });

      await user.updateBalance(1000);
      expect(user.balance).toBe(1000);

      await user.updateBalance(-500);
      expect(user.balance).toBe(500);
    });
  });

  describe('Ad Model', () => {
    let testUser;

    beforeEach(async () => {
      testUser = await User.create({
        telegram_user_id: 333333333,
        username: 'adcreator',
        first_name: 'Creator',
        role: 'client'
      });
    });

    test('should create a new ad', async () => {
      const adData = {
        creator_id: testUser.id,
        title: 'Test Service',
        description: 'This is a test service description',
        type: 'service_offer',
        price_from: 1000,
        price_to: 2000
      };

      const ad = await Ad.create(adData);

      expect(ad).toBeDefined();
      expect(ad.title).toBe('Test Service');
      expect(ad.type).toBe('service_offer');
      expect(ad.status).toBe('pending');
    });

    test('should find ads by creator', async () => {
      await Ad.create({
        creator_id: testUser.id,
        title: 'Service 1',
        description: 'Description 1',
        type: 'service_offer'
      });

      await Ad.create({
        creator_id: testUser.id,
        title: 'Service 2',
        description: 'Description 2',
        type: 'task_request'
      });

      const ads = await Ad.findByCreator(testUser.id);
      expect(ads).toHaveLength(2);
    });

    test('should search ads with filters', async () => {
      const ad1 = await Ad.create({
        creator_id: testUser.id,
        title: 'Web Development',
        description: 'Professional web development services',
        type: 'service_offer'
      });

      await ad1.update({ status: 'published' });

      const results = await Ad.search({ search: 'web' });
      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('Web Development');
    });

    test('should increment views and responses', async () => {
      const ad = await Ad.create({
        creator_id: testUser.id,
        title: 'Test Ad',
        description: 'Test description',
        type: 'service_offer'
      });

      await ad.incrementViews();
      expect(ad.views).toBe(1);

      await ad.incrementResponses();
      expect(ad.responses).toBe(1);
    });
  });

  describe('Payment Model', () => {
    let testUser, testAd;

    beforeEach(async () => {
      testUser = await User.create({
        telegram_user_id: 444444444,
        username: 'payer',
        first_name: 'Payer',
        role: 'requester'
      });

      testAd = await Ad.create({
        creator_id: testUser.id,
        title: 'Paid Service',
        description: 'Service that requires payment',
        type: 'service_offer',
        price_from: 5000
      });
    });

    test('should create a payment', async () => {
      const paymentData = {
        user_id: testUser.id,
        ad_id: testAd.id,
        amount: 5000,
        currency: 'RUB',
        payment_provider: 'stripe',
        payment_id: 'pi_test123'
      };

      const payment = await Payment.create(paymentData);

      expect(payment).toBeDefined();
      expect(payment.amount).toBe(5000);
      expect(payment.status).toBe('pending');
    });

    test('should find payments by user', async () => {
      await Payment.create({
        user_id: testUser.id,
        ad_id: testAd.id,
        amount: 1000,
        currency: 'RUB'
      });

      const payments = await Payment.findByUser(testUser.id);
      expect(payments).toHaveLength(1);
    });

    test('should update payment status', async () => {
      const payment = await Payment.create({
        user_id: testUser.id,
        ad_id: testAd.id,
        amount: 2000,
        currency: 'RUB'
      });

      await payment.update({ status: 'completed' });
      expect(payment.status).toBe('completed');
    });
  });

  describe('ChatSession Model', () => {
    let client, requester, testAd;

    beforeEach(async () => {
      client = await User.create({
        telegram_user_id: 555555555,
        username: 'client',
        first_name: 'Client',
        role: 'client'
      });

      requester = await User.create({
        telegram_user_id: 666666666,
        username: 'requester',
        first_name: 'Requester',
        role: 'requester'
      });

      testAd = await Ad.create({
        creator_id: client.id,
        title: 'Chat Service',
        description: 'Service for chat testing',
        type: 'service_offer'
      });
    });

    test('should create a chat session', async () => {
      const sessionData = {
        ad_id: testAd.id,
        client_id: client.id,
        requester_id: requester.id
      };

      const session = await ChatSession.create(sessionData);

      expect(session).toBeDefined();
      expect(session.session_id).toBeDefined();
      expect(session.status).toBe('active');
    });

    test('should add and retrieve messages', async () => {
      const session = await ChatSession.create({
        ad_id: testAd.id,
        client_id: client.id,
        requester_id: requester.id
      });

      await session.addMessage(client.id, 'Hello from client');
      await session.addMessage(requester.id, 'Hello from requester');

      const messages = await session.getMessages();
      expect(messages).toHaveLength(2);
      expect(messages[0].message_text).toBe('Hello from client');
    });

    test('should end chat session', async () => {
      const session = await ChatSession.create({
        ad_id: testAd.id,
        client_id: client.id,
        requester_id: requester.id
      });

      await session.end();
      expect(session.status).toBe('ended');
      expect(session.ended_at).toBeDefined();
    });

    test('should identify participants correctly', async () => {
      const session = await ChatSession.create({
        ad_id: testAd.id,
        client_id: client.id,
        requester_id: requester.id
      });

      expect(session.isParticipant(client.id)).toBe(true);
      expect(session.isParticipant(requester.id)).toBe(true);
      expect(session.isParticipant(999999)).toBe(false);

      expect(session.getOtherParticipant(client.id)).toBe(requester.id);
      expect(session.getOtherParticipant(requester.id)).toBe(client.id);
    });
  });
});