const User = require('../models/User');
const Ad = require('../models/Ad');
const Payment = require('../models/Payment');
const ChatSession = require('../models/ChatSession');
const ModerationService = require('../services/ModerationService');
const PaymentService = require('../services/PaymentService');
const ChatService = require('../services/ChatService');
const { Markup } = require('telegraf');
const Utils = require('../utils');

class EnhancedHandlers {
  constructor(bot) {
    this.bot = bot;
    this.moderationService = new ModerationService(bot);
    this.chatService = new ChatService(bot);
    this.userStates = new Map(); // userId -> state object
  }

  // Enhanced start handler with role selection
  async start(ctx) {
    try {
      const telegramUser = ctx.from;
      let user = await User.findByTelegramId(telegramUser.id);

      if (!user) {
        // New user - show role selection
        await ctx.reply(`🏛️ *Добро пожаловать в AgoraHub!*

Для начала работы выберите вашу роль:

🔧 *Клиент (Исполнитель)* - предлагаю услуги
📋 *Заказчик (Requester)* - ищу исполнителей

Вы сможете изменить роль позже в настройках профиля.`, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🔧 Клиент', callback_data: 'select_role_client' },
                { text: '📋 Заказчик', callback_data: 'select_role_requester' }
              ]
            ]
          }
        });
        return;
      }

      // Existing user - show main menu
      await this.showMainMenu(ctx);
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Role selection handler
  async selectRole(ctx, role) {
    try {
      const telegramUser = ctx.from;
      
      const user = await User.create({
        telegram_user_id: telegramUser.id,
        username: telegramUser.username,
        first_name: telegramUser.first_name,
        role: role,
        verified: false
      });

      const roleText = role === 'client' ? 'Клиент (Исполнитель)' : 'Заказчик';
      
      await ctx.editMessageText(`✅ *Регистрация завершена!*

Ваша роль: *${roleText}*

Теперь вы можете:
${role === 'client' ? 
  '• Создавать объявления о ваших услугах\n• Получать заказы от клиентов' : 
  '• Искать нужные услуги\n• Связываться с исполнителями'}
• Использовать анонимный чат
• Совершать безопасные платежи

Для размещения объявлений потребуется верификация телефона.`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🚀 Перейти в главное меню', callback_data: 'main_menu' }]
          ]
        }
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Enhanced main menu
  async showMainMenu(ctx) {
    try {
      const user = await User.findByTelegramId(ctx.from.id);
      if (!user) {
        return await this.start(ctx);
      }

      const roleEmoji = user.role === 'client' ? '🔧' : '📋';
      const roleText = user.role === 'client' ? 'Клиент' : 'Заказчик';

      const menuText = `🏛️ *AgoraHub* - Главное меню

${roleEmoji} *Роль:* ${roleText}
${user.verified ? '✅ Верифицирован' : '⏳ Требуется верификация'}

Выберите действие:`;

      const keyboard = [
        [{ text: '🔍 Найти услуги', callback_data: 'search_services' }],
        [{ text: '📢 Создать объявление', callback_data: 'create_ad' }],
        [{ text: '💬 Мои чаты', callback_data: 'my_chats' }],
        [{ text: '📋 Мои объявления', callback_data: 'my_ads' }],
        [{ text: '💳 Платежи', callback_data: 'payments' }],
        [{ text: '👤 Профиль', callback_data: 'profile' }]
      ];

      if (ctx.callbackQuery) {
        await ctx.editMessageText(menuText, {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: keyboard }
        });
      } else {
        await ctx.reply(menuText, {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: keyboard }
        });
      }
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Enhanced ad creation with multi-step process
  async createAd(ctx) {
    try {
      const user = await User.findByTelegramId(ctx.from.id);
      if (!user) {
        return await this.start(ctx);
      }

      if (!user.verified) {
        await ctx.editMessageText(`🔐 *Требуется верификация*

Для создания объявлений необходимо подтвердить номер телефона.

Это помогает поддерживать высокое качество услуг и доверие между пользователями.`, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [{ text: '📱 Верифицировать телефон', callback_data: 'verify_phone' }],
              [{ text: '🔙 Назад', callback_data: 'main_menu' }]
            ]
          }
        });
        return;
      }

      // Start ad creation process
      this.userStates.set(ctx.from.id, {
        action: 'creating_ad',
        step: 'type',
        adData: {}
      });

      const typeText = user.role === 'client' ? 
        'Вы создаете объявление о предоставляемой услуге' :
        'Вы создаете запрос на выполнение задачи';

      await ctx.editMessageText(`📢 *Создание объявления*

${typeText}

*Шаг 1 из 5: Тип объявления*

Выберите тип объявления:`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🔧 Предлагаю услугу', callback_data: 'ad_type_service_offer' }],
            [{ text: '📋 Ищу исполнителя', callback_data: 'ad_type_task_request' }],
            [{ text: '🔙 Отмена', callback_data: 'main_menu' }]
          ]
        }
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Ad creation step handlers
  async handleAdType(ctx, type) {
    try {
      const state = this.userStates.get(ctx.from.id);
      if (!state || state.action !== 'creating_ad') return;

      state.adData.type = type;
      state.step = 'title';
      this.userStates.set(ctx.from.id, state);

      await ctx.editMessageText(`📢 *Создание объявления*

*Шаг 2 из 5: Заголовок*

Введите краткий и понятный заголовок для вашего объявления:

*Примеры:*
• "Ремонт квартир под ключ"
• "Нужен веб-дизайнер для сайта"
• "Уборка квартир и офисов"`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🔙 Назад', callback_data: 'create_ad' }]
          ]
        }
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async handleAdTitle(ctx) {
    try {
      const state = this.userStates.get(ctx.from.id);
      if (!state || state.action !== 'creating_ad' || state.step !== 'title') return;

      const title = ctx.message.text.trim();
      if (title.length < 5 || title.length > 100) {
        await ctx.reply('❌ Заголовок должен содержать от 5 до 100 символов. Попробуйте еще раз:');
        return;
      }

      state.adData.title = title;
      state.step = 'description';
      this.userStates.set(ctx.from.id, state);

      await ctx.reply(`📢 *Создание объявления*

*Шаг 3 из 5: Описание*

Подробно опишите вашу услугу или задачу:

• Что именно вы предлагаете/ищете
• Какой опыт у вас есть
• Особенности работы
• Требования к заказчику/исполнителю

*Минимум 20 символов, максимум 1000.*`, {
        parse_mode: 'Markdown'
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async handleAdDescription(ctx) {
    try {
      const state = this.userStates.get(ctx.from.id);
      if (!state || state.action !== 'creating_ad' || state.step !== 'description') return;

      const description = ctx.message.text.trim();
      if (description.length < 20 || description.length > 1000) {
        await ctx.reply('❌ Описание должно содержать от 20 до 1000 символов. Попробуйте еще раз:');
        return;
      }

      state.adData.description = description;
      state.step = 'price';
      this.userStates.set(ctx.from.id, state);

      await ctx.reply(`📢 *Создание объявления*

*Шаг 4 из 5: Цена*

Укажите стоимость услуги:

*Форматы:*
• "5000" - фиксированная цена
• "5000-10000" - диапазон цен
• "договорная" - цена по договоренности

Цена указывается в рублях.`, {
        parse_mode: 'Markdown'
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async handleAdPrice(ctx) {
    try {
      const state = this.userStates.get(ctx.from.id);
      if (!state || state.action !== 'creating_ad' || state.step !== 'price') return;

      const priceText = ctx.message.text.trim().toLowerCase();
      let priceFrom = null;
      let priceTo = null;

      if (priceText !== 'договорная') {
        const priceMatch = priceText.match(/^(\d+)(?:-(\d+))?$/);
        if (!priceMatch) {
          await ctx.reply('❌ Неверный формат цены. Используйте: "5000", "5000-10000" или "договорная"');
          return;
        }

        priceFrom = parseInt(priceMatch[1]);
        priceTo = priceMatch[2] ? parseInt(priceMatch[2]) : null;

        if (priceTo && priceTo <= priceFrom) {
          await ctx.reply('❌ Максимальная цена должна быть больше минимальной');
          return;
        }
      }

      state.adData.price_from = priceFrom;
      state.adData.price_to = priceTo;
      state.step = 'districts';
      this.userStates.set(ctx.from.id, state);

      await ctx.reply(`📢 *Создание объявления*

*Шаг 5 из 5: Районы работы*

Укажите районы Москвы, где вы готовы работать:

*Примеры:*
• "ЦАО, САО" - конкретные округа
• "Центр" - центральные районы
• "Вся Москва" - без ограничений
• "Онлайн" - удаленная работа`, {
        parse_mode: 'Markdown'
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async handleAdDistricts(ctx) {
    try {
      const state = this.userStates.get(ctx.from.id);
      if (!state || state.action !== 'creating_ad' || state.step !== 'districts') return;

      const districts = ctx.message.text.trim();
      if (districts.length < 2 || districts.length > 200) {
        await ctx.reply('❌ Укажите районы работы (от 2 до 200 символов)');
        return;
      }

      state.adData.districts = districts;
      this.userStates.set(ctx.from.id, state);

      // Show preview and confirmation
      await this.showAdPreview(ctx, state.adData);
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async showAdPreview(ctx, adData) {
    try {
      const typeText = adData.type === 'service_offer' ? '🔧 Предложение услуги' : '📋 Запрос задачи';
      const priceText = adData.price_from ? 
        `${adData.price_from}${adData.price_to ? `-${adData.price_to}` : ''}₽` : 
        'Договорная';

      const previewText = `📋 *Предварительный просмотр объявления*

🏷 *Тип:* ${typeText}
📝 *Заголовок:* ${adData.title}

*Описание:*
${adData.description}

💰 *Цена:* ${priceText}
🏘 *Районы:* ${adData.districts}

Все верно? Объявление будет отправлено на модерацию.`;

      await ctx.reply(previewText, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Опубликовать', callback_data: 'confirm_ad' }],
            [{ text: '✏️ Редактировать', callback_data: 'edit_ad' }],
            [{ text: '❌ Отмена', callback_data: 'cancel_ad' }]
          ]
        }
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async confirmAd(ctx) {
    try {
      const state = this.userStates.get(ctx.from.id);
      if (!state || state.action !== 'creating_ad') return;

      const user = await User.findByTelegramId(ctx.from.id);
      if (!user) return;

      // Create ad
      const ad = await Ad.create({
        creator_id: user.id,
        ...state.adData
      });

      // Submit for moderation
      await this.moderationService.submitForModeration(ad);

      // Clear state
      this.userStates.delete(ctx.from.id);

      await ctx.editMessageText(`✅ *Объявление создано!*

📝 *"${ad.title}"*

Ваше объявление отправлено на модерацию. Обычно проверка занимает до 30 минут.

Вы получите уведомление, когда объявление будет одобрено и опубликовано.`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🏠 Главное меню', callback_data: 'main_menu' }]
          ]
        }
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Admin moderation commands
  async approveAd(ctx) {
    try {
      const match = ctx.message.text.match(/\/approve_ad (\d+)/);
      if (!match) {
        await ctx.reply('❌ Использование: /approve_ad <id>');
        return;
      }

      const adId = parseInt(match[1]);
      const ad = await this.moderationService.approveAd(adId, ctx.from.id);

      await ctx.reply(`✅ Объявление #${adId} одобрено и опубликовано`);
    } catch (error) {
      await ctx.reply(`❌ Ошибка: ${error.message}`);
    }
  }

  async rejectAd(ctx) {
    try {
      const match = ctx.message.text.match(/\/reject_ad (\d+)(?:\s+(.+))?/);
      if (!match) {
        await ctx.reply('❌ Использование: /reject_ad <id> [причина]');
        return;
      }

      const adId = parseInt(match[1]);
      const reason = match[2] || null;
      
      await this.moderationService.rejectAd(adId, reason, ctx.from.id);

      await ctx.reply(`❌ Объявление #${adId} отклонено${reason ? `\nПричина: ${reason}` : ''}`);
    } catch (error) {
      await ctx.reply(`❌ Ошибка: ${error.message}`);
    }
  }

  // Chat functionality
  async startChatWithAd(ctx, adId) {
    try {
      const user = await User.findByTelegramId(ctx.from.id);
      if (!user) return;

      const session = await this.chatService.startChat(ctx.from.id, adId);
      
      await ctx.editMessageText(`💬 *Чат начат*

Анонимный чат с исполнителем активирован. Напишите ваше сообщение.`, {
        parse_mode: 'Markdown'
      });
    } catch (error) {
      await ctx.reply(`❌ Ошибка: ${error.message}`);
    }
  }

  async endChat(ctx) {
    try {
      const success = await this.chatService.endChat(ctx.from.id);
      
      if (success) {
        await ctx.reply('✅ Чат завершен');
      } else {
        await ctx.reply('❌ У вас нет активных чатов');
      }
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Handle regular messages (for chat relay and ad creation)
  async handleMessage(ctx) {
    try {
      const userId = ctx.from.id;
      const messageText = ctx.message.text;

      // Check if user is in ad creation process
      const state = this.userStates.get(userId);
      if (state && state.action === 'creating_ad') {
        switch (state.step) {
          case 'title':
            return await this.handleAdTitle(ctx);
          case 'description':
            return await this.handleAdDescription(ctx);
          case 'price':
            return await this.handleAdPrice(ctx);
          case 'districts':
            return await this.handleAdDistricts(ctx);
        }
      }

      // Check if user is in active chat
      if (this.chatService.isUserInActiveChat(userId)) {
        const relayed = await this.chatService.relayMessage(userId, messageText);
        if (relayed) {
          // Add checkmark to show message was sent
          await ctx.react('✅');
          return;
        }
      }

      // Default message handling
      await ctx.reply('Используйте /start для возврата в главное меню или выберите действие из доступных кнопок.');
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Payment handlers
  async requestPayment(ctx, sessionId) {
    try {
      const session = await ChatSession.findBySessionId(sessionId);
      if (!session) return;

      const ad = await Ad.findById(session.ad_id);
      if (!ad) return;

      const amount = ad.price_from || 1000; // Default amount if not specified

      await ctx.editMessageText(`💳 *Запрос оплаты*

📝 *Услуга:* ${ad.title}
💰 *Сумма:* ${amount}₽

Отправьте заказчику запрос на оплату?`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Отправить запрос', callback_data: `send_payment_request_${sessionId}_${amount}` }],
            [{ text: '❌ Отмена', callback_data: 'cancel_payment' }]
          ]
        }
      });
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  async sendPaymentRequest(ctx, sessionId, amount) {
    try {
      const session = await ChatSession.findBySessionId(sessionId);
      if (!session) return;

      const requester = await User.findByTelegramId(session.requester_id);
      const ad = await Ad.findById(session.ad_id);

      if (!requester || !ad) return;

      // Create payment intent
      const paymentData = await PaymentService.createPaymentIntent(
        requester.telegram_user_id,
        ad.id,
        amount
      );

      // Send payment request to requester
      await this.bot.telegram.sendMessage(requester.telegram_user_id,
        `💳 *Запрос на оплату*

📝 *Услуга:* ${ad.title}
💰 *Сумма:* ${amount}₽

Исполнитель запрашивает оплату за услугу.`, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '💳 Оплатить', callback_data: `pay_${paymentData.payment.id}` }],
            [{ text: '❌ Отклонить', callback_data: `decline_payment_${paymentData.payment.id}` }]
          ]
        }
      });

      await ctx.editMessageText('✅ Запрос на оплату отправлен заказчику');
    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }

  // Callback query router
  async handleCallback(ctx) {
    try {
      const data = ctx.callbackQuery.data;

      // Role selection
      if (data.startsWith('select_role_')) {
        const role = data.replace('select_role_', '');
        return await this.selectRole(ctx, role);
      }

      // Ad creation
      if (data.startsWith('ad_type_')) {
        const type = data.replace('ad_type_', '');
        return await this.handleAdType(ctx, type);
      }

      // Main navigation
      switch (data) {
        case 'main_menu':
          return await this.showMainMenu(ctx);
        case 'create_ad':
          return await this.createAd(ctx);
        case 'confirm_ad':
          return await this.confirmAd(ctx);
        case 'cancel_ad':
          this.userStates.delete(ctx.from.id);
          return await this.showMainMenu(ctx);
      }

      // Chat actions
      if (data.startsWith('end_chat_')) {
        const sessionId = data.replace('end_chat_', '');
        await this.chatService.endChat(ctx.from.id, sessionId);
        return await ctx.editMessageText('✅ Чат завершен');
      }

      // Payment actions
      if (data.startsWith('request_payment_')) {
        const sessionId = data.replace('request_payment_', '');
        return await this.requestPayment(ctx, sessionId);
      }

      if (data.startsWith('send_payment_request_')) {
        const parts = data.replace('send_payment_request_', '').split('_');
        const sessionId = parts[0];
        const amount = parseInt(parts[1]);
        return await this.sendPaymentRequest(ctx, sessionId, amount);
      }

      // Contact ad creator
      if (data.startsWith('contact_')) {
        const adId = parseInt(data.replace('contact_', ''));
        return await this.startChatWithAd(ctx, adId);
      }

      // Moderation actions (admin only)
      if (data.startsWith('approve_ad_')) {
        const adId = parseInt(data.replace('approve_ad_', ''));
        await this.moderationService.approveAd(adId, ctx.from.id);
        return await ctx.editMessageText(`✅ Объявление #${adId} одобрено`);
      }

      if (data.startsWith('reject_ad_')) {
        const adId = parseInt(data.replace('reject_ad_', ''));
        await this.moderationService.rejectAd(adId, null, ctx.from.id);
        return await ctx.editMessageText(`❌ Объявление #${adId} отклонено`);
      }

    } catch (error) {
      Utils.handleError(ctx, error);
    }
  }
}

module.exports = EnhancedHandlers;