/**
 * Preload Script - Context Bridge para comunicação segura
 */

const { contextBridge, ipcRenderer } = require('electron');

// API exposta para o renderer de forma segura
const electronAPI = {
  // Player Core APIs
  activatePlayer: (activationKey) => ipcRenderer.invoke('activate-player', activationKey),
  getPlayerStatus: () => ipcRenderer.invoke('get-player-status'),
  playerControl: (action) => ipcRenderer.invoke('player-control', action),

  // Event listeners para eventos do Player Core
  onShowActivation: (callback) => {
    ipcRenderer.on('show-activation', (event, data) => callback(data));
  },
  onPlayerActivated: (callback) => {
    ipcRenderer.on('player-activated', (event, data) => callback(data));
  },
  onActivationFailed: (callback) => {
    ipcRenderer.on('activation-failed', (event, data) => callback(data));
  },
  onPlaylistReady: (callback) => {
    ipcRenderer.on('playlist-ready', (event, data) => callback(data));
  },
  onMediaChanged: (callback) => {
    ipcRenderer.on('media-changed', (event, data) => callback(data));
  },
  onStatusChanged: (callback) => {
    ipcRenderer.on('status-changed', (event, data) => callback(data));
  },

  // Configuração
  config: {
    get: (key, defaultValue) => ipcRenderer.invoke('config:get', key, defaultValue),
    set: (key, value) => ipcRenderer.invoke('config:set', key, value),
    getAll: () => ipcRenderer.invoke('config:getAll'),
    reset: () => ipcRenderer.invoke('config:reset')
  },

  // Aplicação
  app: {
    getInfo: () => ipcRenderer.invoke('app:getInfo'),
    restart: () => ipcRenderer.invoke('app:restart'),
    quit: () => ipcRenderer.invoke('app:quit'),
    getPath: (name) => ipcRenderer.invoke('app:getPath', name)
  },

  // Sistema
  system: {
    getMemoryUsage: () => ipcRenderer.invoke('system:getMemoryUsage'),
    forceGC: () => ipcRenderer.invoke('system:forceGC'),
    getCPUUsage: () => ipcRenderer.invoke('system:getCPUUsage'),
    clearCache: () => ipcRenderer.invoke('system:clearCache')
  },

  // Logs
  log: {
    send: (level, message, meta) => ipcRenderer.invoke('log:send', level, message, meta),
    getRecent: (lines) => ipcRenderer.invoke('log:getRecent', lines),
    clear: () => ipcRenderer.invoke('log:clear')
  },

  // Utilitários
  utils: {
    // Listener para eventos do main process
    on: (channel, callback) => {
      const validChannels = [
        'config-changed',
        'playlist-updated',
        'player-status-changed',
        'system-health',
        'memory-warning',
        'error-occurred',
        'show-activation',
        'player-activated',
        'activation-failed',
        'playlist-ready',
        'media-changed',
        'status-changed'
      ];
      
      if (validChannels.includes(channel)) {
        ipcRenderer.on(channel, callback);
        
        // Retornar função de cleanup
        return () => {
          ipcRenderer.removeListener(channel, callback);
        };
      } else {
        throw new Error(`Canal IPC inválido: ${channel}`);
      }
    },

    // Remover listener
    off: (channel, callback) => {
      ipcRenderer.removeListener(channel, callback);
    },

    // Remover todos os listeners de um canal
    removeAllListeners: (channel) => {
      ipcRenderer.removeAllListeners(channel);
    }
  }
};

// Expor API de forma segura
contextBridge.exposeInMainWorld('electronAPI', electronAPI);

// Logger para o renderer process
const rendererLogger = {
  debug: (message, meta) => electronAPI.log.send('debug', message, meta),
  info: (message, meta) => electronAPI.log.send('info', message, meta),
  warn: (message, meta) => electronAPI.log.send('warn', message, meta),
  error: (message, meta) => electronAPI.log.send('error', message, meta)
};

contextBridge.exposeInMainWorld('log', rendererLogger);

// Versão da API (para compatibilidade)
contextBridge.exposeInMainWorld('API_VERSION', '3.0.0');

// Informações de debug apenas em desenvolvimento
if (process.env.NODE_ENV === 'development') {
  contextBridge.exposeInMainWorld('DEBUG_INFO', {
    platform: process.platform,
    arch: process.arch,
    versions: process.versions
  });
}

// Interceptar erros não capturados no renderer
window.addEventListener('DOMContentLoaded', () => {
  // Interceptar erros JavaScript
  window.addEventListener('error', (event) => {
    rendererLogger.error('Erro JavaScript não capturado:', {
      message: event.message,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
      stack: event.error?.stack
    });
  });

  // Interceptar promises rejeitadas
  window.addEventListener('unhandledrejection', (event) => {
    rendererLogger.error('Promise rejeitada não tratada:', {
      reason: event.reason,
      stack: event.reason?.stack
    });
  });

  // Log inicial do renderer
  rendererLogger.info('Renderer process inicializado', {
    url: window.location.href,
    userAgent: navigator.userAgent
  });
});