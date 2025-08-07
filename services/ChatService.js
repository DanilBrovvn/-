const ChatSession = require('../models/ChatSession');
const User = require('../models/User');
const Ad = require('../models/Ad');

class ChatService {
  constructor(bot) {
    this.bot = bot;
    this.activeSessions = new Map(); // userId -> sessionId
  }

  async startChat(requesterId, adId) {
    try {
      const ad = await Ad.findById(adId);
      if (!ad) {
        throw new Error('Ad not found');
      }

      if (ad.status !== 'published') {
        throw new Error('Ad is not published');
      }

      const requester = await User.findByTelegramId(requesterId);
      const client = await User.findByTelegramId(ad.creator_id);

      if (!requester || !client) {
        throw new Error('User not found');
      }

      if (requester.id === client.id) {
        throw new Error('Cannot start chat with yourself');
      }

      // Check if there's already an active session
      const existingSession = await ChatSession.findActiveByUsers(client.id, requester.id);
      if (existingSession) {
        return existingSession;
      }

      // Create new session
      const session = await ChatSession.create({
        ad_id: adId,
        client_id: client.id,
        requester_id: requester.id
      });

      // Track active sessions
      this.activeSessions.set(client.telegram_user_id, session.session_id);
      this.activeSessions.set(requester.telegram_user_id, session.session_id);

      // Increment ad responses
      await ad.incrementResponses();

      // Notify both parties
      await this.bot.telegram.sendMessage(client.telegram_user_id,
        `💬 *Новый чат по объявлению*

📝 *"${ad.title}"*

Пользователь заинтересовался вашим объявлением и хочет обсудить детали.

🔒 *Анонимный чат активен*
Все сообщения будут переданы собеседнику анонимно.

Для завершения чата используйте команду /end_chat`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '💰 Запросить оплату', callback_data: `request_payment_${session.session_id}` }],
            [{ text: '❌ Завершить чат', callback_data: `end_chat_${session.session_id}` }]
          ]
        }
      });

      await this.bot.telegram.sendMessage(requester.telegram_user_id,
        `💬 *Чат с исполнителем начат*

📝 *Объявление:* "${ad.title}"

🔒 *Анонимный чат активен*
Ваши сообщения будут переданы исполнителю анонимно.

Напишите ваше сообщение, и оно будет передано собеседнику.

Для завершения чата используйте команду /end_chat`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '💳 Оплатить услугу', callback_data: `pay_service_${session.session_id}` }],
            [{ text: '❌ Завершить чат', callback_data: `end_chat_${session.session_id}` }]
          ]
        }
      });

      return session;
    } catch (error) {
      console.error('Error starting chat:', error);
      throw error;
    }
  }

  async relayMessage(senderId, messageText, messageType = 'text') {
    try {
      const sessionId = this.activeSessions.get(senderId);
      if (!sessionId) {
        return false; // No active session
      }

      const session = await ChatSession.findBySessionId(sessionId);
      if (!session || session.status !== 'active') {
        this.activeSessions.delete(senderId);
        return false;
      }

      const sender = await User.findByTelegramId(senderId);
      if (!sender || !session.isParticipant(sender.id)) {
        return false;
      }

      // Save message
      await session.addMessage(sender.id, messageText, messageType);

      // Get recipient
      const recipientId = session.getOtherParticipant(sender.id);
      const recipient = await User.findByTelegramId(recipientId);

      if (!recipient) {
        throw new Error('Recipient not found');
      }

      // Determine sender role for display
      const senderRole = sender.id === session.client_id ? 'Исполнитель' : 'Заказчик';

      // Relay message
      await this.bot.telegram.sendMessage(recipient.telegram_user_id,
        `💬 *${senderRole}:*\n${messageText}`, {
        parse_mode: 'Markdown'
      });

      return true;
    } catch (error) {
      console.error('Error relaying message:', error);
      throw error;
    }
  }

  async endChat(userId, sessionId = null) {
    try {
      let session;
      
      if (sessionId) {
        session = await ChatSession.findBySessionId(sessionId);
      } else {
        const userSessionId = this.activeSessions.get(userId);
        if (userSessionId) {
          session = await ChatSession.findBySessionId(userSessionId);
        }
      }

      if (!session || session.status !== 'active') {
        return false;
      }

      const user = await User.findByTelegramId(userId);
      if (!user || !session.isParticipant(user.id)) {
        return false;
      }

      // End session
      await session.end();

      // Remove from active sessions
      const client = await User.findByTelegramId(session.client_id);
      const requester = await User.findByTelegramId(session.requester_id);

      if (client) this.activeSessions.delete(client.telegram_user_id);
      if (requester) this.activeSessions.delete(requester.telegram_user_id);

      // Notify both parties
      const endMessage = `💬 *Чат завершен*

Анонимный чат был завершен. Спасибо за использование AgoraHub!

Если сделка состоялась, не забудьте оставить отзыв.`;

      if (client) {
        await this.bot.telegram.sendMessage(client.telegram_user_id, endMessage, {
          parse_mode: 'Markdown'
        });
      }

      if (requester) {
        await this.bot.telegram.sendMessage(requester.telegram_user_id, endMessage, {
          parse_mode: 'Markdown'
        });
      }

      return true;
    } catch (error) {
      console.error('Error ending chat:', error);
      throw error;
    }
  }

  async getUserActiveSession(userId) {
    try {
      const sessionId = this.activeSessions.get(userId);
      if (!sessionId) return null;

      const session = await ChatSession.findBySessionId(sessionId);
      if (!session || session.status !== 'active') {
        this.activeSessions.delete(userId);
        return null;
      }

      return session;
    } catch (error) {
      console.error('Error getting user active session:', error);
      return null;
    }
  }

  async getChatHistory(sessionId, limit = 50) {
    try {
      const session = await ChatSession.findBySessionId(sessionId);
      if (!session) return [];

      return await session.getMessages(limit);
    } catch (error) {
      console.error('Error getting chat history:', error);
      return [];
    }
  }

  isUserInActiveChat(userId) {
    return this.activeSessions.has(userId);
  }
}

module.exports = ChatService;