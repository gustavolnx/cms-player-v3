/**
 * Event Manager - Sistema básico de eventos
 * Usado pelos managers para comunicação
 */

class EventManager {
  constructor() {
    this.eventHandlers = new Map();
  }

  /**
   * Adicionar listener de evento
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
          console.error(`Erro no handler de evento ${event}:`, error);
        }
      });
    }
  }

  /**
   * Limpar todos os eventos
   */
  clear() {
    this.eventHandlers.clear();
  }
}

module.exports = EventManager;