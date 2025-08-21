/**
 * Window Manager - Gerenciamento de janelas do Electron
 */

const { BrowserWindow, screen } = require('electron');
const path = require('path');
const Logger = require('../utils/logger');
const Config = require('../core/config');

const log = Logger.create('window');
const isDev = process.env.NODE_ENV === 'development';

class WindowManager {
  constructor() {
    this.mainWindow = null;
    this.isFullscreen = false;
    
    // Configurações padrão da janela - FORÇAR TUDO
    this.defaultWindowOptions = {
      frame: false, // Sem borda para player
      show: true, // FORÇAR MOSTRAR IMEDIATAMENTE - FODA-SE O READY-TO-SHOW
      backgroundColor: '#000000', // Fundo preto
      webPreferences: {
        nodeIntegration: false, // Segurança
        contextIsolation: true, // Segurança
        enableRemoteModule: false, // Segurança
        sandbox: false,
        preload: path.join(__dirname, '../renderer/preload.js'),
        backgroundThrottling: false, // Não throttlear em background
        offscreen: false,
        webSecurity: !isDev
      }
    };
  }

  /**
   * Criar janela principal
   */
  async createMainWindow() {
    try {
      log.info('📱 Criando janela principal...');

      // Obter configurações personalizadas
      const config = Config.getInstance();
      const windowConfig = config.get('window', {});

      // Detectar display primário (como no new-player)
      const primaryDisplay = screen.getPrimaryDisplay();
      const { width, height } = primaryDisplay.workAreaSize;

      // Em produção: sempre fullscreen. Em dev: janela normal.
      const shouldBeFullscreen = !isDev;
      
      // Configurações da janela (exatamente como new-player)
      const windowOptions = {
        ...this.defaultWindowOptions,
        width,
        height,
        fullscreen: shouldBeFullscreen // Direto nas opções como new-player
      };

      log.info(`🖥️ CRIANDO JANELA: ${width}x${height}, fullscreen: ${shouldBeFullscreen}`);

      // Criar janela
      this.mainWindow = new BrowserWindow(windowOptions);

      // Configurar eventos da janela
      this.setupWindowEvents();

      // Carregar conteúdo
      await this.loadContent();

      // Configurar display
      this.setupDisplay(windowConfig);

      // Configurar eventos (exatamente como new-player)
      this.mainWindow.once('ready-to-show', () => {
        log.info('🎬 Janela pronta para exibição');
        this.isFullscreen = shouldBeFullscreen;
        this.mainWindow.show();
        
        if (isDev) {
          this.mainWindow.webContents.openDevTools();
        }
      });

      // TIMEOUT FINAL: Se ready-to-show não disparar em 3 segundos, FORÇAR
      setTimeout(() => {
        if (!this.mainWindow.isVisible()) {
          log.warn('⚠️ ready-to-show não disparou, FORÇANDO exibição da janela');
          this.isFullscreen = shouldBeFullscreen;
          this.mainWindow.show();
          
          if (isDev) {
            this.mainWindow.webContents.openDevTools();
          }
        }
      }, 3000);

      log.info('✅ JANELA CRIADA, aguardando ready-to-show...');

      return this.mainWindow;

    } catch (error) {
      log.error('❌ Erro ao criar janela principal:', error);
      throw error;
    }
  }

  /**
   * Configurar eventos da janela
   */
  setupWindowEvents() {
    if (!this.mainWindow) return;

    // Janela foi fechada
    this.mainWindow.on('closed', () => {
      log.info('Janela principal foi fechada');
      this.mainWindow = null;
    });

    // Janela minimizada
    this.mainWindow.on('minimize', () => {
      log.debug('Janela minimizada');
    });

    // Janela maximizada
    this.mainWindow.on('maximize', () => {
      log.debug('Janela maximizada');
    });

    // Janela entrou em fullscreen
    this.mainWindow.on('enter-full-screen', () => {
      log.debug('Janela entrou em fullscreen');
      this.isFullscreen = true;
    });

    // Janela saiu de fullscreen
    this.mainWindow.on('leave-full-screen', () => {
      log.debug('Janela saiu de fullscreen');
      this.isFullscreen = false;
    });

    // Janela ficou responsiva/irresponsiva
    this.mainWindow.on('responsive', () => {
      log.debug('Janela ficou responsiva');
    });

    this.mainWindow.on('unresponsive', () => {
      log.warn('⚠️ Janela ficou irresponsiva');
    });

    // Páginas carregadas
    this.mainWindow.webContents.on('did-finish-load', () => {
      log.debug('Conteúdo da janela carregado');
    });

    // Erro ao carregar
    this.mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
      log.error('❌ Falha ao carregar conteúdo:', {
        errorCode,
        errorDescription,
        url: validatedURL
      });
    });

    // Crash da janela
    this.mainWindow.webContents.on('crashed', () => {
      log.error('💥 Crash da janela principal');
      this.handleWindowCrash();
    });

    // DevTools apenas em desenvolvimento
    if (isDev) {
      this.mainWindow.webContents.on('before-input-event', (event, input) => {
        // F12 para DevTools
        if (input.key === 'F12' && input.type === 'keyDown') {
          this.mainWindow.webContents.toggleDevTools();
        }
        // F11 para fullscreen
        if (input.key === 'F11' && input.type === 'keyDown') {
          this.toggleFullscreen();
        }
        // Esc para sair de fullscreen
        if (input.key === 'Escape' && input.type === 'keyDown' && this.isFullscreen) {
          this.setFullscreen(false);
        }
      });
    }
  }

  /**
   * Carregar conteúdo da janela
   */
  async loadContent() {
    const htmlPath = path.join(__dirname, '../renderer/index.html');
    
    try {
      await this.mainWindow.loadFile(htmlPath);
      log.info('Conteúdo HTML carregado');
    } catch (error) {
      log.error('Erro ao carregar HTML:', error);
      throw error;
    }
  }

  /**
   * Configurar display
   */
  setupDisplay(config) {
    if (!this.mainWindow) return;

    // Configurar cursor
    if (config.hideCursor !== false && !isDev) {
      this.mainWindow.webContents.insertCSS(`
        * {
          cursor: none !important;
        }
      `);
    }

    // Desabilitar seleção de texto
    if (config.disableSelection !== false) {
      this.mainWindow.webContents.insertCSS(`
        * {
          -webkit-user-select: none;
          -moz-user-select: none;
          -ms-user-select: none;
          user-select: none;
        }
      `);
    }

    // CSS customizado
    if (config.customCSS) {
      this.mainWindow.webContents.insertCSS(config.customCSS);
    }
  }

  /**
   * Mostrar janela
   */
  showWindow() {
    if (!this.mainWindow) return;

    this.mainWindow.show();
    
    // Em produção, focar e trazer para frente
    if (!isDev) {
      this.mainWindow.focus();
      this.mainWindow.setAlwaysOnTop(true, 'screen-saver');
    }

    log.info('Janela principal exibida');
  }

  /**
   * Focar janela principal
   */
  focusMainWindow() {
    if (this.mainWindow) {
      if (this.mainWindow.isMinimized()) {
        this.mainWindow.restore();
      }
      this.mainWindow.focus();
      this.mainWindow.show();
    }
  }

  /**
   * Alternar fullscreen
   */
  toggleFullscreen() {
    if (this.mainWindow) {
      const isFullscreen = this.mainWindow.isFullScreen();
      this.mainWindow.setFullScreen(!isFullscreen);
    }
  }

  /**
   * Definir fullscreen
   */
  setFullscreen(fullscreen) {
    if (this.mainWindow) {
      this.mainWindow.setFullScreen(fullscreen);
    }
  }

  /**
   * Tratar crash da janela
   */
  handleWindowCrash() {
    log.error('Tentando recuperar de crash da janela...');
    
    setTimeout(() => {
      if (this.mainWindow && this.mainWindow.webContents.isCrashed()) {
        this.mainWindow.webContents.reload();
        log.info('Janela recarregada após crash');
      }
    }, 1000);
  }

  /**
   * Obter janela principal
   */
  getMainWindow() {
    return this.mainWindow;
  }

  /**
   * Verificar se janela está disponível
   */
  isMainWindowReady() {
    return this.mainWindow && !this.mainWindow.isDestroyed();
  }

  /**
   * Enviar evento para o renderer process
   */
  sendToRenderer(channel, data) {
    if (this.isMainWindowReady()) {
      this.mainWindow.webContents.send(channel, data);
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        log.info('Fechando janela principal...');
        this.mainWindow.removeAllListeners();
        this.mainWindow.webContents.removeAllListeners();
        this.mainWindow.close();
      }
    } catch (error) {
      log.error('Erro ao limpar janela:', error);
    }
  }
}

module.exports = WindowManager;