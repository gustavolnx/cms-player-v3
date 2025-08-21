/**
 * Video Handler - Reprodução otimizada de vídeos
 * Suporte a diferentes formatos e controle avançado
 */

const Logger = require('../../utils/logger');

const log = Logger.create('media-video');

class VideoHandler {
  constructor() {
    this.isInitialized = false;
    
    // Configurações
    this.supportedFormats = ['mp4', 'webm', 'ogg', 'avi', 'mov', 'mkv'];
    this.defaultSizeMode = 'contain';
    this.loadTimeout = 60000; // 60 segundos para vídeos
    this.bufferTimeout = 10000; // 10 segundos para buffer inicial
    
    // Cache de metadados
    this.metadataCache = new Map();
  }

  /**
   * Inicializar handler de vídeos
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🎥 Inicializando handler de vídeos...');

      // Detectar suporte a formatos
      await this.detectFormatSupport();

      // Configurar interceptação de erros
      this.setupErrorHandling();

      this.isInitialized = true;
      log.info('✅ Handler de vídeos inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar handler de vídeos:', error);
      throw error;
    }
  }

  /**
   * Detectar suporte a formatos de vídeo
   */
  async detectFormatSupport() {
    const video = document.createElement('video');
    const formatTests = {
      mp4: 'video/mp4; codecs="avc1.42E01E"',
      webm: 'video/webm; codecs="vp8, vorbis"',
      ogg: 'video/ogg; codecs="theora"'
    };

    for (const [format, mimeType] of Object.entries(formatTests)) {
      const support = video.canPlayType(mimeType);
      log.debug(`Formato ${format}: ${support}`);
      
      if (support === '' && this.supportedFormats.includes(format)) {
        // Remover formato não suportado
        const index = this.supportedFormats.indexOf(format);
        this.supportedFormats.splice(index, 1);
      }
    }
  }

  /**
   * Configurar tratamento de erros
   */
  setupErrorHandling() {
    // Interceptar erros globais de vídeo
    window.addEventListener('error', (event) => {
      if (event.target && event.target.tagName === 'VIDEO') {
        log.warn('Erro de vídeo interceptado:', event.target.src);
        this.handleVideoError(event.target, event.error);
      }
    }, true);
  }

  /**
   * Criar elemento de vídeo
   */
  async createElement(mediaData) {
    try {
      if (!mediaData.url) {
        throw new Error('URL do vídeo não fornecida');
      }

      log.debug('🎥 Criando elemento de vídeo:', mediaData.name || mediaData.url);

      // Criar elemento video
      const videoElement = document.createElement('video');
      
      // Configurar classes
      videoElement.className = 'media-video';
      
      // Aplicar modo de tamanho
      const sizeMode = mediaData.sizeMode || this.defaultSizeMode;
      videoElement.classList.add(sizeMode);
      
      // Configurar atributos básicos
      videoElement.controls = false; // Sem controles por padrão
      videoElement.autoplay = false; // Não autoplay até estar pronto
      videoElement.muted = true; // Muted para permitir autoplay
      videoElement.loop = false; // Controlaremos o loop externamente
      videoElement.preload = 'metadata';
      videoElement.playsInline = true; // Importante para mobile
      
      // Configurar tratamento de eventos
      this.setupVideoEvents(videoElement, mediaData);

      // Adicionar método de limpeza personalizado
      videoElement.destroy = () => {
        this.cleanupVideoElement(videoElement);
      };

      // Carregar vídeo
      await this.loadVideoWithTimeout(videoElement, mediaData.url);

      return videoElement;

    } catch (error) {
      log.error('Erro ao criar elemento de vídeo:', error);
      throw error;
    }
  }

  /**
   * Configurar eventos do vídeo
   */
  setupVideoEvents(videoElement, mediaData) {
    // Evento de carregamento de metadados
    videoElement.addEventListener('loadedmetadata', () => {
      this.handleMetadataLoaded(videoElement, mediaData);
    });

    // Evento de dados carregados
    videoElement.addEventListener('loadeddata', () => {
      log.debug('📊 Dados do vídeo carregados');
    });

    // Evento de buffer suficiente
    videoElement.addEventListener('canplay', () => {
      log.debug('▶️ Vídeo pronto para reprodução');
    });

    // Evento de buffer completo
    videoElement.addEventListener('canplaythrough', () => {
      log.debug('✅ Vídeo completamente carregado');
    });

    // Evento de início de reprodução
    videoElement.addEventListener('play', () => {
      log.debug('▶️ Reprodução de vídeo iniciada');
    });

    // Evento de pausa
    videoElement.addEventListener('pause', () => {
      log.debug('⏸️ Reprodução de vídeo pausada');
    });

    // Evento de fim
    videoElement.addEventListener('ended', () => {
      log.debug('⏹️ Reprodução de vídeo finalizada');
    });

    // Eventos de erro
    videoElement.addEventListener('error', (event) => {
      this.handleVideoError(videoElement, event);
    });

    // Evento de stall (travamento)
    videoElement.addEventListener('stalled', () => {
      log.warn('⚠️ Reprodução de vídeo travada');
    });

    // Evento de waiting (buffering)
    videoElement.addEventListener('waiting', () => {
      log.debug('⏳ Vídeo fazendo buffer...');
    });
  }

  /**
   * Carregar vídeo com timeout
   */
  loadVideoWithTimeout(videoElement, url) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error('Timeout no carregamento do vídeo'));
      }, this.loadTimeout);

      const cleanup = () => {
        clearTimeout(timeoutId);
        videoElement.removeEventListener('canplay', onCanPlay);
        videoElement.removeEventListener('error', onError);
      };

      const onCanPlay = () => {
        cleanup();
        log.debug('✅ Vídeo carregado com sucesso');
        resolve(videoElement);
      };

      const onError = (event) => {
        cleanup();
        const error = videoElement.error || new Error('Falha no carregamento do vídeo');
        reject(error);
      };

      videoElement.addEventListener('canplay', onCanPlay, { once: true });
      videoElement.addEventListener('error', onError, { once: true });

      // Definir src para iniciar carregamento
      videoElement.src = url;
    });
  }

  /**
   * Tratar metadados carregados
   */
  handleMetadataLoaded(videoElement, mediaData) {
    try {
      const metadata = {
        duration: videoElement.duration,
        videoWidth: videoElement.videoWidth,
        videoHeight: videoElement.videoHeight,
        readyState: videoElement.readyState
      };

      // Adicionar ao cache de metadados
      this.metadataCache.set(mediaData.url, metadata);

      log.debug('📊 Metadados do vídeo:', metadata);

      // Otimizar configurações baseadas nos metadados
      this.optimizeVideoSettings(videoElement, metadata);

    } catch (error) {
      log.warn('Erro ao processar metadados do vídeo:', error);
    }
  }

  /**
   * Otimizar configurações do vídeo
   */
  optimizeVideoSettings(videoElement, metadata) {
    try {
      // Configurar qualidade baseada no tamanho
      if (metadata.videoWidth > 1920) {
        // Vídeo de alta resolução
        videoElement.style.imageRendering = 'auto';
      }

      // Configurar buffer baseado na duração
      if (metadata.duration > 300) { // 5 minutos
        videoElement.preload = 'metadata'; // Não carregar tudo para vídeos longos
      } else {
        videoElement.preload = 'auto'; // Carregar tudo para vídeos curtos
      }

      // Configurar rendering para diferentes resoluções
      const containerWidth = videoElement.offsetWidth || 1920;
      const containerHeight = videoElement.offsetHeight || 1080;
      
      if (metadata.videoWidth < containerWidth / 2) {
        videoElement.style.imageRendering = 'crisp-edges';
      }

    } catch (error) {
      log.debug('Erro na otimização do vídeo:', error);
    }
  }

  /**
   * Tratar erro de vídeo
   */
  handleVideoError(videoElement, error) {
    const videoError = videoElement.error;
    let errorMessage = 'Erro desconhecido no vídeo';

    if (videoError) {
      switch (videoError.code) {
        case MediaError.MEDIA_ERR_ABORTED:
          errorMessage = 'Carregamento do vídeo foi abortado';
          break;
        case MediaError.MEDIA_ERR_NETWORK:
          errorMessage = 'Erro de rede ao carregar vídeo';
          break;
        case MediaError.MEDIA_ERR_DECODE:
          errorMessage = 'Erro ao decodificar vídeo';
          break;
        case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
          errorMessage = 'Formato de vídeo não suportado';
          break;
      }
    }

    log.error('❌ Erro no vídeo:', errorMessage, videoElement.src);
    
    // Configurar vídeo de fallback
    this.setFallbackVideo(videoElement);
  }

  /**
   * Definir vídeo de fallback
   */
  setFallbackVideo(videoElement) {
    try {
      // Limpar src atual
      videoElement.src = '';
      
      // Adicionar classe de erro
      videoElement.classList.add('error-video');
      
      // Criar conteúdo de erro
      const errorOverlay = document.createElement('div');
      errorOverlay.className = 'video-error-overlay';
      errorOverlay.innerHTML = `
        <div class="error-content">
          <div class="error-icon">🎥</div>
          <div class="error-message">Erro ao carregar vídeo</div>
        </div>
      `;
      
      // Adicionar overlay ao container pai se possível
      if (videoElement.parentNode) {
        videoElement.parentNode.appendChild(errorOverlay);
      }

      log.debug('🔄 Vídeo de fallback configurado');
      
    } catch (error) {
      log.error('Erro ao definir vídeo de fallback:', error);
    }
  }

  /**
   * Preparar elemento para exibição
   */
  async prepareElement(videoElement, mediaData) {
    try {
      // Aplicar configurações específicas de exibição
      if (mediaData.sizeMode) {
        videoElement.className = `media-video ${mediaData.sizeMode}`;
      }

      // Configurar volume
      videoElement.volume = 0.8; // 80% do volume
      videoElement.muted = false; // Desmutear quando preparar

      // Garantir que está pronto para reprodução
      if (videoElement.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA) {
        await this.waitForVideoReady(videoElement);
      }

      // Configurar para iniciar reprodução
      videoElement.currentTime = 0;
      
      log.debug('✅ Elemento de vídeo preparado');

    } catch (error) {
      log.error('Erro ao preparar elemento de vídeo:', error);
      throw error;
    }
  }

  /**
   * Aguardar vídeo estar pronto
   */
  waitForVideoReady(videoElement) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timeout aguardando vídeo ficar pronto'));
      }, this.bufferTimeout);

      const checkReady = () => {
        if (videoElement.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
          clearTimeout(timeout);
          resolve();
        }
      };

      videoElement.addEventListener('canplay', () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });

      // Verificar se já está pronto
      checkReady();
    });
  }

  /**
   * Iniciar reprodução do vídeo
   */
  async startVideo(videoElement) {
    try {
      log.debug('▶️ Iniciando reprodução do vídeo');
      
      // Resetar posição
      videoElement.currentTime = 0;
      
      // Iniciar reprodução
      const playPromise = videoElement.play();
      
      if (playPromise !== undefined) {
        await playPromise;
      }
      
      log.debug('✅ Reprodução do vídeo iniciada');
      
    } catch (error) {
      log.error('Erro ao iniciar reprodução do vídeo:', error);
      
      // Tentar com muted se falhar
      if (!videoElement.muted) {
        log.debug('🔇 Tentando reprodução mutada');
        videoElement.muted = true;
        return this.startVideo(videoElement);
      }
      
      throw error;
    }
  }

  /**
   * Parar reprodução do vídeo
   */
  stopVideo(videoElement) {
    try {
      if (!videoElement.paused) {
        videoElement.pause();
      }
      videoElement.currentTime = 0;
      
      log.debug('⏹️ Reprodução do vídeo parada');
      
    } catch (error) {
      log.error('Erro ao parar vídeo:', error);
    }
  }

  /**
   * Pausar/resumir vídeo
   */
  togglePlayPause(videoElement) {
    try {
      if (videoElement.paused) {
        return videoElement.play();
      } else {
        videoElement.pause();
      }
    } catch (error) {
      log.error('Erro ao alternar play/pause:', error);
      throw error;
    }
  }

  /**
   * Verificar se formato é suportado
   */
  isFormatSupported(url) {
    const extension = url.split('.').pop()?.toLowerCase();
    return this.supportedFormats.includes(extension);
  }

  /**
   * Obter informações do vídeo
   */
  getVideoInfo(videoElement) {
    return {
      duration: videoElement.duration,
      currentTime: videoElement.currentTime,
      videoWidth: videoElement.videoWidth,
      videoHeight: videoElement.videoHeight,
      readyState: videoElement.readyState,
      paused: videoElement.paused,
      ended: videoElement.ended,
      muted: videoElement.muted,
      volume: videoElement.volume,
      src: videoElement.src
    };
  }

  /**
   * Limpar elemento de vídeo
   */
  cleanupVideoElement(videoElement) {
    try {
      // Parar reprodução
      if (!videoElement.paused) {
        videoElement.pause();
      }

      // Limpar src para liberar memória
      videoElement.src = '';
      videoElement.load(); // Forçar limpeza

      // Remover event listeners específicos do vídeo
      const events = ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 
                     'play', 'pause', 'ended', 'error', 'stalled', 'waiting'];
      
      events.forEach(event => {
        videoElement.removeEventListener(event, () => {});
      });

      log.debug('🧹 Elemento de vídeo limpo');

    } catch (error) {
      log.error('Erro ao limpar elemento de vídeo:', error);
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      // Limpar cache de metadados
      this.metadataCache.clear();
      
      log.info('🧹 VideoHandler limpo');
    } catch (error) {
      log.error('Erro ao limpar VideoHandler:', error);
    }
  }
}

module.exports = VideoHandler;