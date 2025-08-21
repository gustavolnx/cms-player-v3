/**
 * Scheduler Manager - Sistema de agendamento avançado
 * Suporte completo a agendamento simples e recorrente baseado na análise do CMS
 */

const Logger = require('../utils/logger');
const Config = require('./config');

const log = Logger.create('scheduler');

class SchedulerManager {
  constructor() {
    this.isInitialized = false;
    this.config = null;
    this.timezone = 'America/Sao_Paulo';
    
    // Estado do scheduler
    this.scheduleCheckTimer = null;
    this.currentScheduledItem = null;
    this.upcomingItems = [];
    this.scheduledItems = [];
    
    // Cache de cálculos de agendamento
    this.scheduleCache = new Map();
    this.cacheTimeout = 5 * 60 * 1000; // 5 minutos
    
    // Event handlers
    this.eventHandlers = new Map();
  }

  /**
   * Inicializar scheduler
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('📅 Inicializando sistema de agendamento...');

      // Obter configurações
      this.config = Config.getInstance();
      const schedulerConfig = this.config.get('scheduler');
      
      this.timezone = schedulerConfig.timezone || 'America/Sao_Paulo';

      // Configurar verificação periódica
      this.setupScheduleChecker(schedulerConfig.checkInterval);

      this.isInitialized = true;
      log.info('✅ Sistema de agendamento inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar scheduler:', error);
      throw error;
    }
  }

  /**
   * Configurar verificação periódica de agendamento
   */
  setupScheduleChecker(checkInterval) {
    if (this.scheduleCheckTimer) {
      clearInterval(this.scheduleCheckTimer);
    }

    if (checkInterval && checkInterval > 0) {
      this.scheduleCheckTimer = setInterval(() => {
        this.checkScheduledItems();
      }, checkInterval);

      log.info(`⏰ Verificação de agendamento configurada (${checkInterval / 1000}s)`);
    }
  }

  /**
   * Processar playlist com agendamento
   */
  processPlaylistWithScheduling(playlist) {
    if (!playlist || !Array.isArray(playlist.items)) {
      log.warn('Playlist inválida para processamento de agendamento');
      return [];
    }

    try {
      log.info(`📅 Processando agendamento para ${playlist.items.length} itens`);
      
      this.scheduledItems = [];
      const currentTime = new Date();

      // Processar cada item da playlist
      for (const item of playlist.items) {
        const scheduledItem = this.processItemScheduling(item, currentTime);
        if (scheduledItem) {
          this.scheduledItems.push(scheduledItem);
        }
      }

      // Ordenar itens por prioridade de agendamento
      this.scheduledItems.sort((a, b) => this.compareSchedulePriority(a, b, currentTime));

      // Calcular próximos itens
      this.calculateUpcomingItems(currentTime);

      log.info(`✅ ${this.scheduledItems.length} itens processados com agendamento`);
      
      return this.scheduledItems;

    } catch (error) {
      log.error('Erro ao processar playlist com agendamento:', error);
      return [];
    }
  }

  /**
   * Processar agendamento de um item individual
   */
  processItemScheduling(item, currentTime = new Date()) {
    try {
      // Criar cópia do item com dados de agendamento
      const scheduledItem = {
        ...item,
        schedulingInfo: {
          type: this.getSchedulingType(item),
          isActive: false,
          nextExecution: null,
          lastExecution: null,
          executionCount: 0
        }
      };

      // Processar baseado no tipo de agendamento
      if (this.hasRecurringSchedule(item)) {
        this.processRecurringSchedule(scheduledItem, currentTime);
      } else if (this.hasSimpleSchedule(item)) {
        this.processSimpleSchedule(scheduledItem, currentTime);
      } else {
        // Item sem agendamento - sempre ativo
        scheduledItem.schedulingInfo.type = 'always';
        scheduledItem.schedulingInfo.isActive = true;
      }

      return scheduledItem;

    } catch (error) {
      log.error('Erro ao processar agendamento do item:', error, item);
      return null;
    }
  }

  /**
   * Determinar tipo de agendamento do item
   */
  getSchedulingType(item) {
    if (this.hasRecurringSchedule(item)) {
      return 'recurring';
    } else if (this.hasSimpleSchedule(item)) {
      return 'simple';
    }
    return 'always';
  }

  /**
   * Verificar se item tem agendamento recorrente
   */
  hasRecurringSchedule(item) {
    return item.recurringType && 
           item.recurringType !== 'none' && 
           item.recurringStartTime && 
           item.recurringEndTime;
  }

  /**
   * Verificar se item tem agendamento simples
   */
  hasSimpleSchedule(item) {
    return item.startDateTime || item.endDateTime;
  }

  /**
   * Processar agendamento recorrente
   */
  processRecurringSchedule(scheduledItem, currentTime) {
    const item = scheduledItem;
    const recurringInfo = {
      type: item.recurringType,
      days: item.recurringDays || [],
      startTime: item.recurringStartTime,
      endTime: item.recurringEndTime,
      startDate: item.recurringStartDate ? new Date(item.recurringStartDate) : null,
      endDate: item.recurringEndDate ? new Date(item.recurringEndDate) : null
    };

    log.info(`📅 Processando item com agendamento recorrente:`, {
      id: item.id,
      name: item.name,
      recurringType: recurringInfo.type,
      recurringDays: recurringInfo.days,
      startTime: recurringInfo.startTime,
      endTime: recurringInfo.endTime,
      startDate: recurringInfo.startDate,
      endDate: recurringInfo.endDate,
      currentTime: currentTime.toISOString(),
      currentDay: currentTime.getDay()
    });

    // Verificar se está no período de validade
    if (!this.isInValidDateRange(currentTime, recurringInfo.startDate, recurringInfo.endDate)) {
      log.info(`❌ Item fora do período de validade: ${item.name}`);
      scheduledItem.schedulingInfo.isActive = false;
      scheduledItem.schedulingInfo.nextExecution = this.calculateNextRecurringExecution(recurringInfo, currentTime);
      return;
    }

    // Verificar se deve reproduzir agora
    const shouldPlay = this.shouldPlayRecurringNow(recurringInfo, currentTime);
    scheduledItem.schedulingInfo.isActive = shouldPlay;

    // Calcular próxima execução
    scheduledItem.schedulingInfo.nextExecution = this.calculateNextRecurringExecution(recurringInfo, currentTime);

    log.info(`📋 Agendamento recorrente processado:`, {
      id: item.id,
      name: item.name,
      type: recurringInfo.type,
      isActive: shouldPlay,
      nextExecution: scheduledItem.schedulingInfo.nextExecution
    });
  }

  /**
   * Processar agendamento simples
   */
  processSimpleSchedule(scheduledItem, currentTime) {
    const item = scheduledItem;
    const startTime = item.startDateTime ? new Date(item.startDateTime) : null;
    const endTime = item.endDateTime ? new Date(item.endDateTime) : null;

    // Verificar se está no período de reprodução
    const shouldPlay = this.shouldPlaySimpleNow(startTime, endTime, currentTime);
    scheduledItem.schedulingInfo.isActive = shouldPlay;

    // Próxima execução para agendamento simples
    if (startTime && startTime > currentTime) {
      scheduledItem.schedulingInfo.nextExecution = startTime;
    }

    log.debug(`Agendamento simples processado:`, {
      id: item.id,
      isActive: shouldPlay,
      startTime,
      endTime
    });
  }

  /**
   * Verificar se deve reproduzir item recorrente agora
   */
  shouldPlayRecurringNow(recurringInfo, currentTime) {
    const currentDay = currentTime.getDay(); // 0 = domingo, 1 = segunda, ..., 4 = quinta
    const currentTimeStr = this.formatTimeString(currentTime);
    
    // Debug detalhado
    log.debug(`🔍 Verificando agendamento recorrente:`, {
      currentDay: currentDay,
      currentDayName: ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][currentDay],
      currentTime: currentTimeStr,
      recurringDays: recurringInfo.days,
      recurringType: recurringInfo.type,
      startTime: recurringInfo.startTime,
      endTime: recurringInfo.endTime
    });
    
    // Verificar dia da semana
    // Para agendamento recorrente, DEVE ter dias especificados
    if (!recurringInfo.days || recurringInfo.days.length === 0) {
      log.debug(`❌ Agendamento recorrente sem dias especificados - item inativo`);
      return false;
    }
    
    log.debug(`📅 Verificando dias permitidos: ${recurringInfo.days} vs atual: ${currentDay}`);
    
    if (!recurringInfo.days.includes(currentDay)) {
      log.debug(`❌ Dia atual (${currentDay}) não está nos dias permitidos (${recurringInfo.days})`);
      return false;
    } else {
      log.debug(`✅ Dia atual (${currentDay}) está nos dias permitidos`);
    }

    // Verificar horário
    const startTime = recurringInfo.startTime;
    const endTime = recurringInfo.endTime;
    
    const timeInRange = this.isTimeInRange(currentTimeStr, startTime, endTime);
    
    log.debug(`⏰ Verificando horário: ${currentTimeStr} entre ${startTime} e ${endTime} = ${timeInRange}`);

    return timeInRange;
  }

  /**
   * Verificar se deve reproduzir item simples agora
   */
  shouldPlaySimpleNow(startTime, endTime, currentTime) {
    const now = currentTime.getTime();

    // Se tem data de início, verificar se já passou
    if (startTime && now < startTime.getTime()) {
      return false;
    }

    // Se tem data de fim, verificar se ainda não passou
    if (endTime && now > endTime.getTime()) {
      return false;
    }

    return true;
  }

  /**
   * Verificar se data está no range válido
   */
  isInValidDateRange(currentTime, startDate, endDate) {
    const now = currentTime.getTime();

    if (startDate && now < startDate.getTime()) {
      return false;
    }

    if (endDate && now > endDate.getTime()) {
      return false;
    }

    return true;
  }

  /**
   * Verificar se horário está no range
   */
  isTimeInRange(currentTime, startTime, endTime) {
    if (!startTime || !endTime) return true;

    // Converter strings de tempo para minutos
    const currentMinutes = this.timeStringToMinutes(currentTime);
    const startMinutes = this.timeStringToMinutes(startTime);
    const endMinutes = this.timeStringToMinutes(endTime);

    // Verificar se o horário atual está no intervalo
    if (startMinutes <= endMinutes) {
      // Intervalo normal (ex: 09:00 - 17:00)
      return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
    } else {
      // Intervalo que cruza meia-noite (ex: 22:00 - 06:00)
      return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
    }
  }

  /**
   * Converter string de tempo para minutos
   */
  timeStringToMinutes(timeString) {
    const [hours, minutes] = timeString.split(':').map(Number);
    return (hours * 60) + minutes;
  }

  /**
   * Formatar Date para string de tempo HH:mm
   */
  formatTimeString(date) {
    return date.toTimeString().substring(0, 5);
  }

  /**
   * Calcular próxima execução recorrente
   */
  calculateNextRecurringExecution(recurringInfo, currentTime) {
    try {
      const nextExec = new Date(currentTime);
      
      // Baseado no tipo de recorrência
      switch (recurringInfo.type) {
        case 'daily':
          return this.calculateNextDailyExecution(recurringInfo, currentTime);
        
        case 'weekly':
          return this.calculateNextWeeklyExecution(recurringInfo, currentTime);
        
        case 'monthly':
          return this.calculateNextMonthlyExecution(recurringInfo, currentTime);
        
        case 'custom':
          return this.calculateNextCustomExecution(recurringInfo, currentTime);
        
        default:
          return null;
      }
    } catch (error) {
      log.error('Erro ao calcular próxima execução recorrente:', error);
      return null;
    }
  }

  /**
   * Calcular próxima execução diária
   */
  calculateNextDailyExecution(recurringInfo, currentTime) {
    const next = new Date(currentTime);
    const [startHour, startMinute] = recurringInfo.startTime.split(':').map(Number);
    
    next.setHours(startHour, startMinute, 0, 0);
    
    // Se já passou da hora hoje, vai para amanhã
    if (next <= currentTime) {
      next.setDate(next.getDate() + 1);
    }
    
    return next;
  }

  /**
   * Calcular próxima execução semanal
   */
  calculateNextWeeklyExecution(recurringInfo, currentTime) {
    if (!recurringInfo.days || recurringInfo.days.length === 0) {
      return null;
    }

    const next = new Date(currentTime);
    const [startHour, startMinute] = recurringInfo.startTime.split(':').map(Number);
    const currentDay = currentTime.getDay();
    
    // Encontrar próximo dia válido
    const sortedDays = [...recurringInfo.days].sort();
    let nextDay = null;
    
    // Procurar próximo dia na mesma semana
    for (const day of sortedDays) {
      if (day > currentDay || (day === currentDay && currentTime.getHours() < startHour)) {
        nextDay = day;
        break;
      }
    }
    
    // Se não encontrou na semana atual, pegar o primeiro dia da próxima semana
    if (nextDay === null) {
      nextDay = sortedDays[0];
      next.setDate(next.getDate() + (7 - currentDay + nextDay));
    } else {
      next.setDate(next.getDate() + (nextDay - currentDay));
    }
    
    next.setHours(startHour, startMinute, 0, 0);
    return next;
  }

  /**
   * Calcular próxima execução mensal
   */
  calculateNextMonthlyExecution(recurringInfo, currentTime) {
    const next = new Date(currentTime);
    const [startHour, startMinute] = recurringInfo.startTime.split(':').map(Number);
    
    // Por simplicidade, usar o mesmo dia do mês
    // Em um sistema mais complexo, poderia ter opções como "primeiro domingo do mês"
    next.setHours(startHour, startMinute, 0, 0);
    
    if (next <= currentTime) {
      next.setMonth(next.getMonth() + 1);
    }
    
    return next;
  }

  /**
   * Calcular próxima execução customizada
   */
  calculateNextCustomExecution(recurringInfo, currentTime) {
    // Para agendamento customizado, usar lógica similar ao semanal
    return this.calculateNextWeeklyExecution(recurringInfo, currentTime);
  }

  /**
   * Comparar prioridade de agendamento para ordenação
   */
  compareSchedulePriority(itemA, itemB, currentTime) {
    const aActive = itemA.schedulingInfo.isActive;
    const bActive = itemB.schedulingInfo.isActive;
    
    // Itens ativos têm prioridade
    if (aActive && !bActive) return -1;
    if (!aActive && bActive) return 1;
    
    // Se ambos ativos ou inativos, ordenar por ordem original
    return itemA.order - itemB.order;
  }

  /**
   * Calcular próximos itens agendados
   */
  calculateUpcomingItems(currentTime, lookAheadMinutes = 60) {
    const lookAheadTime = new Date(currentTime.getTime() + (lookAheadMinutes * 60 * 1000));
    
    this.upcomingItems = this.scheduledItems
      .filter(item => {
        const nextExec = item.schedulingInfo.nextExecution;
        return nextExec && nextExec >= currentTime && nextExec <= lookAheadTime;
      })
      .sort((a, b) => {
        const aTime = a.schedulingInfo.nextExecution.getTime();
        const bTime = b.schedulingInfo.nextExecution.getTime();
        return aTime - bTime;
      });

    log.debug(`📅 ${this.upcomingItems.length} itens próximos calculados`);
  }

  /**
   * Verificar itens agendados periodicamente
   */
  checkScheduledItems() {
    try {
      const currentTime = new Date();
      let hasChanges = false;

      // Reprocessar itens com agendamento
      for (const item of this.scheduledItems) {
        const wasActive = item.schedulingInfo.isActive;
        
        // Reprocessar agendamento
        if (item.schedulingInfo.type === 'recurring') {
          this.processRecurringSchedule(item, currentTime);
        } else if (item.schedulingInfo.type === 'simple') {
          this.processSimpleSchedule(item, currentTime);
        }
        
        // Verificar se houve mudança
        if (wasActive !== item.schedulingInfo.isActive) {
          hasChanges = true;
          
          if (item.schedulingInfo.isActive) {
            log.info(`📅 Item agendado ativado: ${item.name || item.id}`);
            this.emit('item-activated', item);
          } else {
            log.info(`📅 Item agendado desativado: ${item.name || item.id}`);
            this.emit('item-deactivated', item);
          }
        }
      }

      // Recalcular próximos itens se houver mudanças
      if (hasChanges) {
        this.calculateUpcomingItems(currentTime);
        this.emit('schedule-updated', {
          activeItems: this.getActiveItems(),
          upcomingItems: this.upcomingItems
        });
      }

    } catch (error) {
      log.error('Erro ao verificar itens agendados:', error);
    }
  }

  /**
   * Obter itens atualmente ativos
   */
  getActiveItems() {
    return this.scheduledItems.filter(item => item.schedulingInfo.isActive);
  }

  /**
   * Obter próximos itens agendados
   */
  getUpcomingItems(lookAheadMinutes = 60) {
    const currentTime = new Date();
    this.calculateUpcomingItems(currentTime, lookAheadMinutes);
    return this.upcomingItems;
  }

  /**
   * Obter status do scheduler
   */
  getSchedulerStatus() {
    const activeItems = this.getActiveItems();
    const upcomingItems = this.getUpcomingItems();
    
    return {
      totalItems: this.scheduledItems.length,
      activeItems: activeItems.length,
      upcomingItems: upcomingItems.length,
      currentItem: this.currentScheduledItem,
      timezone: this.timezone,
      lastCheck: new Date(),
      nextCheck: this.scheduleCheckTimer ? new Date(Date.now() + this.config.get('scheduler.checkInterval')) : null
    };
  }

  /**
   * Forçar reprocessamento de agendamento
   */
  forceScheduleUpdate() {
    log.info('🔄 Forçando atualização de agendamento...');
    this.checkScheduledItems();
  }

  /**
   * Limpar cache de agendamento
   */
  clearScheduleCache() {
    this.scheduleCache.clear();
    log.debug('🧹 Cache de agendamento limpo');
  }

  /**
   * Registrar listener de evento
   */
  on(event, handler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    this.eventHandlers.get(event).push(handler);
  }

  /**
   * Remover listener de evento
   */
  off(event, handler) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
      }
    }
  }

  /**
   * Emitir evento
   */
  emit(event, data) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          handler(data);
        } catch (error) {
          log.error(`Erro no handler de evento ${event}:`, error);
        }
      });
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      if (this.scheduleCheckTimer) {
        clearInterval(this.scheduleCheckTimer);
        this.scheduleCheckTimer = null;
      }
      
      this.scheduleCache.clear();
      this.eventHandlers.clear();
      this.scheduledItems = [];
      this.upcomingItems = [];
      this.isInitialized = false;
      
      log.info('🧹 SchedulerManager limpo');
    } catch (error) {
      log.error('Erro ao limpar SchedulerManager:', error);
    }
  }
}

module.exports = SchedulerManager;