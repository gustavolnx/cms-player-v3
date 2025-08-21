/**
 * CMS Player V3 - Renderer Process
 * Interface principal do player com fluxo de ativação
 */

class CmsPlayerRenderer {
  constructor() {
    this.isInitialized = false;
    this.isActivated = false;
    this.currentMedia = null;
    this.playerStatus = null;
    
    // Elementos DOM
    this.elements = {};
    
    // Estado da aplicação
    this.appState = {
      status: 'initializing',
      playerName: null,
      playerId: null,
      isPlaying: false
    };
    
    // Event listeners para cleanup
    this.eventListeners = [];
    
    this.init();
  }

  /**
   * Inicializar aplicação
   */
  async init() {
    try {
      console.log('🎬 CMS Player V3 Renderer iniciando...');

      // Aguardar DOM estar pronto
      if (document.readyState === 'loading') {
        await new Promise(resolve => {
          document.addEventListener('DOMContentLoaded', resolve);
        });
      }

      // Obter elementos DOM
      this.setupDOMElements();

      // Configurar eventos
      this.setupEventListeners();

      // Configurar eventos IPC
      this.setupIPCEvents();

      // Obter hardware ID
      await this.loadHardwareId();

      // Marcar como inicializado
      this.isInitialized = true;
      
      console.log('✅ Renderer inicializado com sucesso');

    } catch (error) {
      console.error('❌ Erro ao inicializar renderer:', error);
      this.showActivationMessage('Erro na inicialização: ' + error.message, 'error');
    }
  }

  /**
   * Configurar referências dos elementos DOM
   */
  setupDOMElements() {
    this.elements = {
      // Tela de ativação
      activationScreen: document.getElementById('activation-screen'),
      activationForm: document.getElementById('activation-form'),
      activationKey: document.getElementById('activation-key'),
      activateButton: document.getElementById('activate-button'),
      hardwareId: document.getElementById('hardware-id'),
      activationMessage: document.getElementById('activation-message'),

      // Player
      app: document.getElementById('app'),
      mediaContainer: document.getElementById('media-container'),
      mediaPlayer: document.getElementById('media-player'),
      infoBar: document.getElementById('info-bar'),
      infoText: document.getElementById('info-text'),
      loadingIndicator: document.getElementById('loading-indicator'),
      errorDisplay: document.getElementById('error-display'),
      errorMessage: document.getElementById('error-message'),
      errorDetails: document.getElementById('error-details'),
      systemStatus: document.getElementById('system-status'),
      statusText: document.getElementById('status-text')
    };

    // Verificar elementos essenciais
    const requiredElements = ['activationScreen', 'activationForm', 'activationKey', 'activateButton'];
    const missingElements = requiredElements.filter(key => !this.elements[key]);

    if (missingElements.length > 0) {
      throw new Error(`Elementos DOM não encontrados: ${missingElements.join(', ')}`);
    }
  }

  /**
   * Configurar event listeners
   */
  setupEventListeners() {
    // Form de ativação
    this.addEventListener(this.elements.activationForm, 'submit', (e) => {
      e.preventDefault();
      this.handleActivation();
    });

    // Botão de ativação
    this.addEventListener(this.elements.activateButton, 'click', (e) => {
      e.preventDefault();
      this.handleActivation();
    });

    // Input de ativação
    this.addEventListener(this.elements.activationKey, 'input', (e) => {
      const hasValue = e.target.value.trim().length > 0;
      this.elements.activateButton.disabled = !hasValue;
    });

    // Eventos de janela
    this.addEventListener(window, 'beforeunload', () => {
      this.cleanup();
    });

    // Eventos de erro global
    this.addEventListener(window, 'error', (event) => {
      console.error('Erro JavaScript:', {
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        stack: event.error?.stack
      });
    });

    // Focus no input quando tela de ativação está visível
    this.addEventListener(this.elements.activationScreen, 'click', () => {
      if (!this.elements.activationScreen.classList.contains('hidden')) {
        this.elements.activationKey.focus();
      }
    });

    // Enter no input de ativação
    this.addEventListener(this.elements.activationKey, 'keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleActivation();
      }
    });
  }

  /**
   * Configurar eventos IPC
   */
  setupIPCEvents() {
    if (!window.electronAPI) {
      console.error('API do Electron não encontrada');
      return;
    }

    // Listener para mostrar tela de ativação
    window.electronAPI.onShowActivation((data) => {
      console.log('📋 Solicitação de ativação recebida:', data);
      this.showActivationScreen(data);
    });

    // Listener para player ativado
    window.electronAPI.onPlayerActivated((data) => {
      console.log('✅ Player ativado com sucesso:', data);
      this.onPlayerActivated(data);
    });

    // Listener para falha na ativação
    window.electronAPI.onActivationFailed((data) => {
      console.log('❌ Falha na ativação:', data);
      this.onActivationFailed(data);
    });

    // Listener para playlist pronta - usar API direta para debug
    if (window.electronAPI && window.electronAPI.utils) {
      window.electronAPI.utils.on('playlist-ready', (event, data) => {
        console.log('📋 Playlist pronta recebida no renderer:', data);
        this.onPlaylistReady(data);
      });
    }

    // Listener para mudança de mídia - usar API direta para debug
    if (window.electronAPI && window.electronAPI.utils) {
      window.electronAPI.utils.on('media-changed', (event, data) => {
        console.log('🎵 Mídia alterada recebida no renderer:', data);
        this.onMediaChanged(data);
      });
    } else {
      console.error('❌ electronAPI.utils não encontrada');
    }

    // Listener para mudança de status
    window.electronAPI.onStatusChanged((data) => {
      console.log('📊 Status alterado:', data);
      this.onStatusChanged(data);
    });
  }

  /**
   * Carregar Hardware ID
   */
  async loadHardwareId() {
    try {
      // Por enquanto, simular hardware ID
      const hardwareId = 'HWID-' + Math.random().toString(36).substr(2, 12).toUpperCase();
      
      if (this.elements.hardwareId) {
        this.elements.hardwareId.textContent = hardwareId;
      }

    } catch (error) {
      console.error('Erro ao carregar Hardware ID:', error);
      if (this.elements.hardwareId) {
        this.elements.hardwareId.textContent = 'Erro ao carregar';
      }
    }
  }

  /**
   * Adicionar event listener com cleanup automático
   */
  addEventListener(element, event, handler, options) {
    element.addEventListener(event, handler, options);
    this.eventListeners.push({ element, event, handler });
  }

  /**
   * Mostrar tela de ativação
   */
  showActivationScreen(data) {
    if (data && data.hardwareId) {
      if (this.elements.hardwareId) {
        this.elements.hardwareId.textContent = data.hardwareId;
      }
    }

    // Mostrar tela de ativação
    if (this.elements.activationScreen) {
      this.elements.activationScreen.classList.remove('hidden');
    }

    // Focar no input
    setTimeout(() => {
      if (this.elements.activationKey) {
        this.elements.activationKey.focus();
      }
    }, 500);

    this.updateAppState('waiting-activation', 'Aguardando ativação...');
  }

  /**
   * Tratar ativação do player
   */
  async handleActivation() {
    const activationKey = this.elements.activationKey.value.trim();

    if (!activationKey) {
      this.showActivationMessage('Digite uma chave de ativação válida', 'error');
      return;
    }

    try {
      // Desabilitar formulário
      this.setActivationFormEnabled(false);
      this.showActivationMessage('Ativando player...', 'info');

      console.log('🔑 Tentando ativar player com chave:', activationKey);

      // Chamar IPC para ativar player
      const result = await window.electronAPI.activatePlayer(activationKey);
      
      if (result.success) {
        console.log('✅ Ativação bem-sucedida');
        this.showActivationMessage('Player ativado com sucesso!', 'success');
      }

    } catch (error) {
      console.error('❌ Erro na ativação:', error);
      this.showActivationMessage(error.message || 'Erro na ativação do player', 'error');
      this.setActivationFormEnabled(true);
    }
  }

  /**
   * Habilitar/desabilitar formulário de ativação
   */
  setActivationFormEnabled(enabled) {
    if (this.elements.activationKey) {
      this.elements.activationKey.disabled = !enabled;
    }
    if (this.elements.activateButton) {
      this.elements.activateButton.disabled = !enabled;
    }
  }

  /**
   * Player ativado com sucesso
   */
  onPlayerActivated(data) {
    this.isActivated = true;
    this.appState.playerName = data.player.name;
    this.appState.playerId = data.player.player_id || data.player._id;

    this.showActivationMessage('Player ativado com sucesso!', 'success');
    
    // Ocultar tela de ativação após 2 segundos
    setTimeout(() => {
      this.hideActivationScreen();
    }, 2000);

    this.updateAppState('authenticated', `Player ativo: ${data.player.name}`);
  }

  /**
   * Falha na ativação
   */
  onActivationFailed(data) {
    this.showActivationMessage(data.error || 'Falha na ativação', 'error');
    this.setActivationFormEnabled(true);
    this.updateAppState('activation-failed', 'Falha na ativação');
  }

  /**
   * Playlist pronta
   */
  onPlaylistReady(data) {
    console.log('📋 Playlist pronta para reprodução:', data.playlist);
    this.updateAppState('ready', `Pronto - ${data.playlist.activeItemCount} itens`);
    
    // Mostrar player
    this.showPlayer();
  }

  /**
   * Mídia alterada
   */
  onMediaChanged(data) {
    this.currentMedia = data.media;
    console.log('🎵 Nova mídia:', data.media);
    
    this.updateAppState('playing', `Reproduzindo: ${data.media.name || data.media.id}`);
    
    // Renderizar mídia
    this.renderMedia(data.media);
  }

  /**
   * Status alterado
   */
  onStatusChanged(data) {
    console.log('📊 Status do player alterado:', data);
    this.playerStatus = data.playerState;
    this.updateAppState(data.newStatus, data.message);
  }

  /**
   * Ocultar tela de ativação
   */
  hideActivationScreen() {
    if (this.elements.activationScreen) {
      this.elements.activationScreen.classList.add('hidden');
    }
  }

  /**
   * Mostrar player
   */
  showPlayer() {
    this.hideActivationScreen();
    
    // Mostrar elementos do player
    if (this.elements.infoBar) {
      this.elements.infoBar.classList.add('visible');
    }
    if (this.elements.systemStatus) {
      this.elements.systemStatus.classList.add('visible');
    }
  }

  /**
   * Renderizar mídia
   */
  renderMedia(media) {
    if (!this.elements.mediaPlayer || !media) return;

    console.log('🎬 Renderizando mídia:', media);

    // Limpar player anterior
    this.elements.mediaPlayer.innerHTML = '';

    try {
      let mediaElement;

      switch (media.type) {
        case 'image':
          console.log('🖼️ Criando elemento de imagem');
          mediaElement = this.createImageElement(media);
          break;
        case 'video':
          console.log('🎥 Criando elemento de vídeo');
          mediaElement = this.createVideoElement(media);
          break;
        case 'html':
        case 'news':
        case 'rss':
          console.log('🌐 Criando elemento HTML/notícias');
          mediaElement = this.createHtmlElement(media);
          break;
        default:
          console.warn('Tipo de mídia não suportado:', media.type);
          this.showError('Tipo não suportado', `Tipo de mídia: ${media.type}`);
          return;
      }

      if (mediaElement) {
        this.elements.mediaPlayer.appendChild(mediaElement);
        mediaElement.classList.add('active');
        console.log('✅ Elemento de mídia adicionado ao player');
        
        // Debug para HTML: verificar se está visível
        if (media.type === 'html' || media.type === 'news' || media.type === 'rss') {
          setTimeout(() => {
            const rect = mediaElement.getBoundingClientRect();
            console.log('📐 Dimensões do iframe:', {
              width: rect.width,
              height: rect.height,
              visible: rect.width > 0 && rect.height > 0
            });
          }, 1000);
        }
      }

    } catch (error) {
      console.error('❌ Erro ao renderizar mídia:', error);
      this.showError('Erro na reprodução', error.message);
    }
  }

  /**
   * Criar elemento de imagem
   */
  createImageElement(media) {
    const img = document.createElement('img');
    img.className = 'media-element media-image';
    img.src = media.url;
    img.alt = media.name || 'Imagem';
    
    // Aplicar modo de tamanho
    if (media.sizeMode) {
      img.classList.add(media.sizeMode);
    }

    img.onerror = () => {
      console.error('Erro ao carregar imagem:', media.url);
      this.showError('Erro ao carregar imagem', media.url);
    };

    return img;
  }

  /**
   * Criar elemento de vídeo
   */
  createVideoElement(media) {
    const video = document.createElement('video');
    video.className = 'media-element media-video';
    video.src = media.url;
    video.autoplay = true;
    video.muted = true; // Necessário para autoplay
    video.controls = false;
    
    // Aplicar modo de tamanho
    if (media.sizeMode) {
      video.classList.add(media.sizeMode);
    }

    video.onerror = () => {
      console.error('Erro ao carregar vídeo:', media.url);
      this.showError('Erro ao carregar vídeo', media.url);
    };

    return video;
  }

  /**
   * Criar elemento HTML
   */
  createHtmlElement(media) {
    console.log('🌐 Criando elemento HTML:', media);
    
    const container = document.createElement('div');
    container.className = 'media-element media-html-container';
    container.style.cssText = `
      width: 100%;
      height: 100%;
      background: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    `;
    
    const iframe = document.createElement('iframe');
    iframe.className = 'media-html-iframe';
    iframe.style.cssText = `
      width: 100%;
      height: 100%;
      border: none;
      background: #fff;
      position: absolute;
      top: 0;
      left: 0;
    `;
    
    iframe.src = media.url;
    iframe.allowFullscreen = true;
    // Sandbox mais permissivo para notícias
    iframe.sandbox = 'allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-top-navigation allow-modals';
    
    // Criar indicador de carregamento
    const loadingDiv = document.createElement('div');
    loadingDiv.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      color: #333;
      font-size: 18px;
      z-index: 1;
    `;
    loadingDiv.textContent = 'Carregando conteúdo...';
    container.appendChild(loadingDiv);
    
    // Timeout para detectar falhas de carregamento
    const loadTimeout = setTimeout(() => {
      console.warn('⚠️ Timeout no carregamento do iframe:', media.url);
      loadingDiv.textContent = 'Falha no carregamento';
      loadingDiv.style.color = '#f44336';
    }, 10000);
    
    // Aguardar carregamento
    iframe.onload = () => {
      console.log('✅ HTML carregado com sucesso:', media.url);
      clearTimeout(loadTimeout);
      loadingDiv.style.display = 'none';
    };

    iframe.onerror = (error) => {
      console.error('❌ Erro ao carregar HTML:', media.url, error);
      clearTimeout(loadTimeout);
      loadingDiv.textContent = 'Erro ao carregar conteúdo';
      loadingDiv.style.color = '#f44336';
      this.showError('Erro ao carregar conteúdo', media.url);
    };
    
    // Detectar problemas de CSP ou loading
    iframe.addEventListener('load', () => {
      try {
        // Verificar se o iframe carregou corretamente
        const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
        if (!iframeDoc || iframeDoc.location.href === 'about:blank') {
          console.warn('⚠️ Iframe pode não ter carregado corretamente');
          loadingDiv.textContent = 'Conteúdo vazio';
          loadingDiv.style.color = '#ff9800';
          loadingDiv.style.display = 'block';
        }
      } catch (e) {
        console.log('🔒 Iframe carregado mas com cross-origin restriction (normal)');
      }
    });
    
    container.appendChild(iframe);
    
    // Log adicional para debug
    console.log('📋 Elemento HTML criado:', {
      url: media.url,
      containerStyle: container.style.cssText,
      iframeStyle: iframe.style.cssText
    });

    return container;
  }

  /**
   * Mostrar mensagem de ativação
   */
  showActivationMessage(message, type = 'info') {
    if (!this.elements.activationMessage) return;

    this.elements.activationMessage.textContent = message;
    this.elements.activationMessage.className = `activation-message ${type} show`;

    // Auto-ocultar após 5 segundos se não for info
    if (type !== 'info') {
      setTimeout(() => {
        this.elements.activationMessage.classList.remove('show');
      }, 5000);
    }
  }

  /**
   * Atualizar estado da aplicação
   */
  updateAppState(status, message) {
    this.appState.status = status;
    
    // Atualizar texto de status
    if (this.elements.statusText) {
      this.elements.statusText.textContent = message || status;
      this.elements.statusText.className = `status-${status}`;
    }

    // Atualizar texto de info
    if (this.elements.infoText) {
      this.elements.infoText.textContent = message || `Status: ${status}`;
    }

    console.log('📊 Estado atualizado:', { status, message });
  }

  /**
   * Mostrar erro
   */
  showError(message, details = '') {
    if (this.elements.errorDisplay) {
      this.elements.errorMessage.textContent = message;
      this.elements.errorDetails.textContent = details;
      this.elements.errorDisplay.classList.add('visible');

      // Auto-ocultar após 5 segundos
      setTimeout(() => {
        this.elements.errorDisplay.classList.remove('visible');
      }, 5000);
    }

    this.updateAppState('error', message);
    console.error('Erro exibido:', { message, details });
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      console.log('Limpando recursos do renderer...');

      // Remover event listeners
      this.eventListeners.forEach(({ element, event, handler }) => {
        element.removeEventListener(event, handler);
      });
      this.eventListeners = [];

      console.log('Recursos do renderer limpos');
    } catch (error) {
      console.error('Erro durante limpeza do renderer:', error);
    }
  }
}

// Inicializar quando o script carregar
let playerRenderer;

if (typeof window !== 'undefined') {
  // Aguardar um pouco para garantir que tudo foi carregado
  setTimeout(() => {
    playerRenderer = new CmsPlayerRenderer();
  }, 100);
} else {
  console.error('Ambiente de janela não encontrado');
}