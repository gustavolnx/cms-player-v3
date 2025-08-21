/**
 * CMS Player V3 - Main Process
 * Entry point do aplicativo Electron
 */

const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const isDev = process.env.NODE_ENV === 'development';

// Importar módulos principais
const WindowManager = require('./window');
const Logger = require('../utils/logger');
const Config = require('../core/config');
const PlayerCore = require('../core/player');
const IpcHandlers = require('./ipc/handlers');

// Configurar logger
const log = Logger.create('main');

class CmsPlayerApp {
  constructor() {
    this.windowManager = null;
    this.playerCore = null;
    this.isReady = false;
    
    this.setupAppEvents();
    this.setupProcessEvents();
  }

  /**
   * Configurar eventos da aplicação
   */
  setupAppEvents() {
    // Aplicação pronta
    app.whenReady().then(() => {
      this.onReady();
    });

    // Todas as janelas foram fechadas
    app.on('window-all-closed', () => {
      this.onAllWindowsClosed();
    });

    // Aplicação foi ativada (macOS)
    app.on('activate', () => {
      this.onActivate();
    });

    // Aplicação vai ser finalizada
    app.on('before-quit', (event) => {
      this.onBeforeQuit(event);
    });

    // Segunda instância tentou iniciar
    app.on('second-instance', () => {
      this.onSecondInstance();
    });
  }

  /**
   * Configurar eventos do processo
   */
  setupProcessEvents() {
    // Tratar erros não capturados
    process.on('uncaughtException', (error) => {
      log.error('Erro não capturado:', error);
      this.cleanup();
      process.exit(1);
    });

    // Tratar promises rejeitadas
    process.on('unhandledRejection', (reason, promise) => {
      log.error('Promise rejeitada não tratada:', reason);
    });

    // Tratar sinais do sistema
    process.on('SIGINT', () => {
      log.info('Recebido SIGINT, finalizando aplicação...');
      this.cleanup();
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      log.info('Recebido SIGTERM, finalizando aplicação...');
      this.cleanup();
      process.exit(0);
    });
  }

  /**
   * Aplicação pronta para iniciar
   */
  async onReady() {
    try {
      log.info('🚀 CMS Player V3 inicializando...');

      // Verificar se é instância única
      if (!this.requestSingleInstanceLock()) {
        return;
      }

      // Inicializar configurações
      await this.initializeConfig();

      // Configurar segurança
      this.setupSecurity();

      // Registrar handlers IPC ANTES da criação da janela
      this.registerIpcHandlers();

      // Criar gerenciador de janelas
      this.windowManager = new WindowManager();
      
      // Criar janela principal
      await this.windowManager.createMainWindow();

      // Inicializar Player Core
      await this.initializePlayerCore();

      this.isReady = true;
      log.info('✅ CMS Player V3 inicializado com sucesso');

    } catch (error) {
      log.error('❌ Erro ao inicializar aplicação:', error);
      app.quit();
    }
  }

  /**
   * Verificar instância única
   */
  requestSingleInstanceLock() {
    const gotTheLock = app.requestSingleInstanceLock();

    if (!gotTheLock) {
      log.warn('Outra instância já está rodando');
      app.quit();
      return false;
    }

    return true;
  }

  /**
   * Inicializar configurações
   */
  async initializeConfig() {
    try {
      const config = Config.getInstance();
      await config.initialize();
      
      log.info('Configuração carregada:', {
        version: app.getVersion(),
        env: isDev ? 'development' : 'production',
        platform: process.platform,
        arch: process.arch
      });
    } catch (error) {
      throw new Error(`Falha ao inicializar configuração: ${error.message}`);
    }
  }

  /**
   * Configurar medidas de segurança
   */
  setupSecurity() {
    // Desabilitar navegação para domínios externos
    app.on('web-contents-created', (event, contents) => {
      contents.on('new-window', (event, url) => {
        event.preventDefault();
        log.warn('Tentativa de abertura de nova janela bloqueada:', url);
      });

      contents.on('will-navigate', (event, url) => {
        if (!url.startsWith('file://') && !url.startsWith('http://localhost')) {
          event.preventDefault();
          log.warn('Tentativa de navegação externa bloqueada:', url);
        }
      });
    });
  }

  /**
   * Inicializar Player Core
   */
  async initializePlayerCore() {
    try {
      log.info('🎯 Inicializando Player Core...');
      
      this.playerCore = new PlayerCore();
      
      // Configurar event listeners do Player Core
      this.setupPlayerCoreEvents();
      
      // Inicializar player
      await this.playerCore.initialize();
      
      log.info('✅ Player Core inicializado');
      
    } catch (error) {
      log.error('❌ Erro ao inicializar Player Core:', error);
      throw error;
    }
  }

  /**
   * Configurar eventos do Player Core
   */
  setupPlayerCoreEvents() {
    // Evento de necessidade de ativação
    this.playerCore.on('activation-required', (data) => {
      log.info('🔐 Ativação do player necessária');
      this.windowManager?.sendToRenderer('show-activation', data);
    });

    // Evento de ativação realizada com sucesso
    this.playerCore.on('player-activated', (data) => {
      log.info('✅ Player ativado com sucesso');
      this.windowManager?.sendToRenderer('player-activated', data);
    });

    // Evento de falha na ativação
    this.playerCore.on('activation-failed', (data) => {
      log.error('❌ Falha na ativação do player');
      this.windowManager?.sendToRenderer('activation-failed', data);
    });

    // Evento de playlist pronta
    this.playerCore.on('playlist-ready', (data) => {
      log.info('📋 Playlist pronta para reprodução');
      this.windowManager?.sendToRenderer('playlist-ready', data);
    });

    // Evento de mudança de mídia
    this.playerCore.on('media-changed', (data) => {
      log.info('🎵 DEBUG: Enviando media-changed para renderer:', data);
      
      // Aguardar um pouco para garantir que o renderer está pronto
      setTimeout(() => {
        this.windowManager?.sendToRenderer('media-changed', data);
      }, 100);
    });

    // Evento de mudança de status
    this.playerCore.on('status-changed', (data) => {
      this.windowManager?.sendToRenderer('status-changed', data);
    });
  }

  /**
   * Registrar handlers IPC
   */
  registerIpcHandlers() {
    log.info('📡 Registrando handlers IPC...');
    
    // Primeiro registrar os handlers base
    IpcHandlers.register();
    
    // Depois registrar os handlers específicos do player
    // Handler de ativação do player
    ipcMain.handle('activate-player', async (event, activationKey) => {
      try {
        if (!this.playerCore) {
          throw new Error('Player Core não inicializado');
        }
        return await this.playerCore.activatePlayerWithKey(activationKey);
      } catch (error) {
        log.error('Erro na ativação via IPC:', error);
        throw error;
      }
    });

    // Handler de status do player
    ipcMain.handle('get-player-status', () => {
      if (!this.playerCore) {
        return { error: 'Player Core não inicializado' };
      }
      return this.playerCore.getPlayerStatus();
    });

    // Handler de controles de reprodução
    ipcMain.handle('player-control', async (event, action) => {
      try {
        if (!this.playerCore) {
          throw new Error('Player Core não inicializado');
        }

        switch (action) {
          case 'play':
            await this.playerCore.play();
            break;
          case 'pause':
            await this.playerCore.pause();
            break;
          case 'stop':
            await this.playerCore.stop();
            break;
          case 'next':
            await this.playerCore.next();
            break;
          case 'previous':
            await this.playerCore.previous();
            break;
          case 'sync':
            await this.playerCore.forceSync();
            break;
          default:
            throw new Error(`Ação não reconhecida: ${action}`);
        }
        return { success: true };
      } catch (error) {
        log.error('Erro no controle do player:', error);
        throw error;
      }
    });

    log.info('✅ Handlers IPC registrados');
  }

  /**
   * Todas as janelas foram fechadas
   */
  onAllWindowsClosed() {
    // No macOS, manter app rodando mesmo sem janelas
    if (process.platform !== 'darwin') {
      this.cleanup();
      app.quit();
    }
  }

  /**
   * App foi ativado (macOS)
   */
  onActivate() {
    // Recriar janela se não houver nenhuma aberta
    if (this.windowManager && BrowserWindow.getAllWindows().length === 0) {
      this.windowManager.createMainWindow();
    }
  }

  /**
   * Antes de finalizar app
   */
  onBeforeQuit(event) {
    if (this.isReady && this.windowManager) {
      log.info('Preparando para finalizar aplicação...');
      this.cleanup();
    }
  }

  /**
   * Segunda instância tentou iniciar
   */
  onSecondInstance() {
    // Focar na janela existente
    if (this.windowManager) {
      this.windowManager.focusMainWindow();
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      log.info('Limpando recursos...');

      // Limpar Player Core
      if (this.playerCore) {
        this.playerCore.cleanup();
        this.playerCore = null;
      }

      // Limpar IPC handlers
      IpcHandlers.cleanup();

      if (this.windowManager) {
        this.windowManager.cleanup();
      }

      // Forçar garbage collection se disponível
      if (global.gc) {
        global.gc();
      }

      log.info('Recursos limpos com sucesso');
    } catch (error) {
      log.error('Erro durante limpeza:', error);
    }
  }
}

// Prevenir instância múltipla no Windows
if (process.platform === 'win32') {
  app.setAppUserModelId('com.cms.player.v3');
}

// Configurações de app
app.setName('CMS Player V3');

// Inicializar aplicação
const cmsPlayerApp = new CmsPlayerApp();

// Exportar para testes
module.exports = cmsPlayerApp;