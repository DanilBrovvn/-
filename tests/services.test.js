const PaymentService = require('../services/PaymentService');
const ModerationService = require('../services/ModerationService');
const ChatService = require('../services/ChatService');
const User = require('../models/User');
const Ad = require('../models/Ad');
const database = require('../config/database');

// Mock Stripe
jest.mock('stripe', () => {
  return jest.fn(() => ({
    paymentIntents: {
      create: jest.fn().mockResolvedValue({
        id: 'pi_test123',
        client_secret: 'pi_test123_secret_test',
        status: 'requires_payment_method'
      }),
      retrieve: jest.fn().mockResolvedValue({
        id: 'pi_test123',
        status: 'succeeded'
      })
    },
    refunds: {
      create: jest.fn().mockResolvedValue({
        id: 're_test123',
        status: 'succeeded',
        amount: 5000
      })
    }
  }));
});

// Mock bot for services
const mockBot = {
  telegram: {
    sendMessage: jest.fn().mockResolvedValue({}),
    editMessageText: jest.fn().mockResolvedValue({})
  },
  botInfo: {
    username: 'testbot'
  }
};

describe('Services', () => {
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
    
    // Clear mock calls
    jest.clearAllMocks();
  });

  describe('PaymentService', () => {
    let testUser, testAd;

    beforeEach(async () => {
      testUser = await User.create({
        telegram_user_id: 123456789,
        username: 'testuser',
        first_name: 'Test',
        role: 'requester'
      });

      testAd = await Ad.create({
        creator_id: testUser.id,
        title: 'Test Service',
        description: 'Test service description',
        type: 'service_offer',
        price_from: 5000
      });
    });

    test('should create payment intent', async () => {
      const result = await PaymentService.createPaymentIntent(
        testUser.telegram_user_id,
        testAd.id,
        5000
      );

      expect(result).toBeDefined();
      expect(result.payment).toBeDefined();
      expect(result.client_secret).toBe('pi_test123_secret_test');
      expect(result.payment_intent_id).toBe('pi_test123');
    });

    test('should confirm payment', async () => {
      // First create a payment
      const paymentResult = await PaymentService.createPaymentIntent(
        testUser.telegram_user_id,
        testAd.id,
        5000
      );

      // Then confirm it
      const confirmResult = await PaymentService.confirmPayment('pi_test123');

      expect(confirmResult.success).toBe(true);
      expect(confirmResult.payment.status).toBe('completed');
    });

    test('should format price correctly', () => {
      const formatted = PaymentService.formatPrice(5000, 'RUB');
      expect(formatted).toContain('5');
      expect(formatted).toContain('000');
    });
  });

  describe('ModerationService', () => {
    let moderationService, testUser, testAd;

    beforeEach(async () => {
      moderationService = new ModerationService(mockBot);
      
      testUser = await User.create({
        telegram_user_id: 987654321,
        username: 'creator',
        first_name: 'Creator',
        role: 'client'
      });

      testAd = await Ad.create({
        creator_id: testUser.id,
        title: 'Moderation Test',
        description: 'This ad needs moderation',
        type: 'service_offer'
      });
    });

    test('should approve ad', async () => {
      const approvedAd = await moderationService.approveAd(testAd.id);

      expect(approvedAd.status).toBe('published');
      expect(mockBot.telegram.sendMessage).toHaveBeenCalled();
    });

    test('should reject ad', async () => {
      const rejectedAd = await moderationService.rejectAd(testAd.id, 'Test rejection');

      expect(rejectedAd.status).toBe('rejected');
      expect(mockBot.telegram.sendMessage).toHaveBeenCalled();
    });

    test('should get pending ads', async () => {
      const pendingAds = await moderationService.getPendingAds();
      expect(pendingAds).toHaveLength(1);
      expect(pendingAds[0].id).toBe(testAd.id);
    });

    test('should get ad stats', async () => {
      const stats = await moderationService.getAdStats();
      expect(stats.pending).toBe(1);
      expect(stats.published).toBe(0);
      expect(stats.rejected).toBe(0);
      expect(stats.total).toBe(1);
    });
  });

  describe('ChatService', () => {
    let chatService, client, requester, testAd;

    beforeEach(async () => {
      chatService = new ChatService(mockBot);
      
      client = await User.create({
        telegram_user_id: 111111111,
        username: 'client',
        first_name: 'Client',
        role: 'client'
      });

      requester = await User.create({
        telegram_user_id: 222222222,
        username: 'requester',
        first_name: 'Requester',
        role: 'requester'
      });

      testAd = await Ad.create({
        creator_id: client.id,
        title: 'Chat Test Service',
        description: 'Service for testing chat',
        type: 'service_offer',
        status: 'published'
      });
    });

    test('should start chat session', async () => {
      const session = await chatService.startChat(requester.telegram_user_id, testAd.id);

      expect(session).toBeDefined();
      expect(session.client_id).toBe(client.id);
      expect(session.requester_id).toBe(requester.id);
      expect(session.status).toBe('active');
      
      // Should notify both parties
      expect(mockBot.telegram.sendMessage).toHaveBeenCalledTimes(2);
    });

    test('should relay messages between participants', async () => {
      const session = await chatService.startChat(requester.telegram_user_id, testAd.id);
      
      const relayed = await chatService.relayMessage(
        requester.telegram_user_id,
        'Hello from requester'
      );

      expect(relayed).toBe(true);
      expect(mockBot.telegram.sendMessage).toHaveBeenCalledWith(
        client.telegram_user_id,
        expect.stringContaining('Hello from requester'),
        expect.any(Object)
      );
    });

    test('should end chat session', async () => {
      const session = await chatService.startChat(requester.telegram_user_id, testAd.id);
      
      const ended = await chatService.endChat(requester.telegram_user_id);

      expect(ended).toBe(true);
      
      // Should notify both parties about chat end
      expect(mockBot.telegram.sendMessage).toHaveBeenCalledWith(
        client.telegram_user_id,
        expect.stringContaining('Чат завершен'),
        expect.any(Object)
      );
    });

    test('should check if user is in active chat', async () => {
      expect(chatService.isUserInActiveChat(requester.telegram_user_id)).toBe(false);
      
      await chatService.startChat(requester.telegram_user_id, testAd.id);
      
      expect(chatService.isUserInActiveChat(requester.telegram_user_id)).toBe(true);
    });

    test('should get user active session', async () => {
      const session = await chatService.startChat(requester.telegram_user_id, testAd.id);
      
      const activeSession = await chatService.getUserActiveSession(requester.telegram_user_id);
      
      expect(activeSession).toBeDefined();
      expect(activeSession.session_id).toBe(session.session_id);
    });
  });
});