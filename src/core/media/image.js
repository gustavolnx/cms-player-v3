/**
 * Image Handler - Reprodução otimizada de imagens
 * Suporte a diferentes formatos e modos de exibição
 */

const Logger = require('../../utils/logger');

const log = Logger.create('media-image');

class ImageHandler {
  constructor() {
    this.isInitialized = false;
    
    // Configurações
    this.supportedFormats = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'];
    this.defaultSizeMode = 'contain';
    this.loadTimeout = 30000; // 30 segundos
    
    // Cache de preload
    this.preloadCache = new Map();
    this.maxPreloadCache = 10;
  }

  /**
   * Inicializar handler de imagens
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🖼️ Inicializando handler de imagens...');

      // Verificar suporte a formatos no navegador
      await this.detectFormatSupport();

      // Configurar interceptação de erros
      this.setupErrorHandling();

      this.isInitialized = true;
      log.info('✅ Handler de imagens inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar handler de imagens:', error);
      throw error;
    }
  }

  /**
   * Detectar suporte a formatos de imagem
   */
  async detectFormatSupport() {
    const supportCheck = {
      webp: 'data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAACyAgCdASoCAAIALmk0mk0iIiIiIgBoSygABc6WWgAA/veff/0PP8bA//LwYAAA',
      avif: 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgABogQEAwgMg8f8D///8WfhwB8+ErK42A='
    };

    for (const [format, testImage] of Object.entries(supportCheck)) {
      try {
        const supported = await this.testImageFormat(testImage);
        if (supported && !this.supportedFormats.includes(format)) {
          this.supportedFormats.push(format);
        }
        log.debug(`Formato ${format}: ${supported ? 'suportado' : 'não suportado'}`);
      } catch (error) {
        log.debug(`Erro ao testar formato ${format}:`, error.message);
      }
    }
  }

  /**
   * Testar suporte a formato de imagem
   */
  testImageFormat(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = dataUrl;
    });
  }

  /**
   * Configurar tratamento de erros
   */
  setupErrorHandling() {
    // Interceptar erros globais de imagem
    window.addEventListener('error', (event) => {
      if (event.target && event.target.tagName === 'IMG') {
        log.warn('Erro de carregamento de imagem interceptado:', event.target.src);
        this.handleImageError(event.target, new Error('Falha no carregamento'));
      }
    }, true);
  }

  /**
   * Criar elemento de imagem
   */
  async createElement(mediaData) {
    try {
      if (!mediaData.url) {
        throw new Error('URL da imagem não fornecida');
      }

      log.debug('🖼️ Criando elemento de imagem:', mediaData.name || mediaData.url);

      // Criar elemento img
      const imgElement = document.createElement('img');
      
      // Configurar classes
      imgElement.className = 'media-image';
      
      // Aplicar modo de tamanho
      const sizeMode = mediaData.sizeMode || this.defaultSizeMode;
      imgElement.classList.add(sizeMode);
      
      // Configurar atributos básicos
      imgElement.alt = mediaData.name || 'Imagem';
      imgElement.draggable = false;
      
      // Aplicar configurações de carregamento otimizado
      imgElement.loading = 'eager'; // Carregar imediatamente
      imgElement.decoding = 'sync'; // Decodificar sincronamente para exibição imediata
      
      // Configurar tratamento de erro
      imgElement.onerror = (error) => {
        this.handleImageError(imgElement, error);
      };
      
      // Configurar callback de carregamento
      imgElement.onload = () => {
        this.handleImageLoad(imgElement, mediaData);
      };

      // Adicionar método de limpeza personalizado
      imgElement.destroy = () => {
        imgElement.onload = null;
        imgElement.onerror = null;
        imgElement.src = '';
      };

      // Carregar imagem
      await this.loadImageWithTimeout(imgElement, mediaData.url);

      return imgElement;

    } catch (error) {
      log.error('Erro ao criar elemento de imagem:', error);
      throw error;
    }
  }

  /**
   * Carregar imagem com timeout
   */
  loadImageWithTimeout(imgElement, url) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        imgElement.onload = null;
        imgElement.onerror = null;
        reject(new Error('Timeout no carregamento da imagem'));
      }, this.loadTimeout);

      imgElement.onload = () => {
        clearTimeout(timeoutId);
        log.debug('✅ Imagem carregada com sucesso');
        resolve(imgElement);
      };

      imgElement.onerror = (error) => {
        clearTimeout(timeoutId);
        reject(new Error('Falha no carregamento da imagem'));
      };

      // Definir src para iniciar carregamento
      imgElement.src = url;
    });
  }

  /**
   * Tratar carregamento bem-sucedido
   */
  handleImageLoad(imgElement, mediaData) {
    try {
      // Otimizar renderização
      this.optimizeImageRendering(imgElement);
      
      // Log de informações da imagem
      log.debug('📊 Imagem carregada:', {
        name: mediaData.name,
        dimensions: `${imgElement.naturalWidth}x${imgElement.naturalHeight}`,
        size: imgElement.src.length
      });

    } catch (error) {
      log.warn('Erro no pós-processamento da imagem:', error);
    }
  }

  /**
   * Tratar erro de carregamento
   */
  handleImageError(imgElement, error) {
    log.error('❌ Erro no carregamento da imagem:', imgElement.src, error);
    
    // Definir imagem de fallback
    this.setFallbackImage(imgElement);
  }

  /**
   * Definir imagem de fallback
   */
  setFallbackImage(imgElement) {
    try {
      // Criar SVG de erro inline
      const errorSvg = this.createErrorSvg();
      imgElement.src = errorSvg;
      imgElement.classList.add('error-image');
      
      log.debug('🔄 Imagem de fallback definida');
      
    } catch (error) {
      log.error('Erro ao definir imagem de fallback:', error);
    }
  }

  /**
   * Criar SVG de erro
   */
  createErrorSvg() {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
        <rect width="400" height="300" fill="#f5f5f5" stroke="#ddd" stroke-width="2"/>
        <g transform="translate(200,150)">
          <circle cx="0" cy="-20" r="40" fill="#ff6b6b" opacity="0.3"/>
          <text x="0" y="-15" text-anchor="middle" font-family="Arial, sans-serif" font-size="30" fill="#ff6b6b">⚠️</text>
          <text x="0" y="15" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="#666">Erro ao carregar imagem</text>
        </g>
      </svg>
    `;
    
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  /**
   * Otimizar renderização da imagem
   */
  optimizeImageRendering(imgElement) {
    try {
      const { naturalWidth, naturalHeight } = imgElement;
      const containerWidth = imgElement.offsetWidth;
      const containerHeight = imgElement.offsetHeight;

      // Aplicar otimizações baseadas no tamanho
      if (naturalWidth > containerWidth * 2 || naturalHeight > containerHeight * 2) {
        // Imagem muito grande - otimizar para performance
        imgElement.style.imageRendering = 'auto';
      } else if (naturalWidth < containerWidth / 2) {
        // Imagem pequena - otimizar qualidade para upscaling
        imgElement.style.imageRendering = 'crisp-edges';
      }

      // Aplicar configurações específicas para diferentes tipos
      if (imgElement.src.includes('.svg')) {
        imgElement.style.imageRendering = 'auto';
      }

    } catch (error) {
      log.debug('Erro na otimização de renderização:', error);
    }
  }

  /**
   * Preparar elemento para exibição
   */
  async prepareElement(imgElement, mediaData) {
    try {
      // Aplicar configurações específicas de exibição
      if (mediaData.sizeMode) {
        imgElement.className = `media-image ${mediaData.sizeMode}`;
      }

      // Configurações específicas para GIFs animados
      if (mediaData.url.toLowerCase().includes('.gif')) {
        imgElement.style.imageRendering = 'auto';
      }

      // Garantir que a imagem está carregada
      if (!imgElement.complete) {
        await new Promise((resolve, reject) => {
          imgElement.onload = resolve;
          imgElement.onerror = reject;
          
          // Se já tem src mas não carregou, recarregar
          const currentSrc = imgElement.src;
          imgElement.src = '';
          imgElement.src = currentSrc;
        });
      }

      log.debug('✅ Elemento de imagem preparado');

    } catch (error) {
      log.error('Erro ao preparar elemento de imagem:', error);
      throw error;
    }
  }

  /**
   * Pré-carregar imagem
   */
  async preloadImage(url) {
    try {
      if (this.preloadCache.has(url)) {
        return this.preloadCache.get(url);
      }

      log.debug('📥 Pré-carregando imagem:', url);

      const img = new Image();
      const loadPromise = new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Falha no pré-carregamento'));
        img.src = url;
      });

      // Adicionar ao cache de preload
      if (this.preloadCache.size >= this.maxPreloadCache) {
        // Remover o mais antigo
        const firstKey = this.preloadCache.keys().next().value;
        this.preloadCache.delete(firstKey);
      }

      this.preloadCache.set(url, loadPromise);
      
      const loadedImg = await loadPromise;
      log.debug('✅ Imagem pré-carregada com sucesso');
      
      return loadedImg;

    } catch (error) {
      log.warn('Falha no pré-carregamento da imagem:', error);
      this.preloadCache.delete(url);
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
   * Obter informações da imagem
   */
  getImageInfo(imgElement) {
    return {
      naturalWidth: imgElement.naturalWidth,
      naturalHeight: imgElement.naturalHeight,
      displayWidth: imgElement.offsetWidth,
      displayHeight: imgElement.offsetHeight,
      complete: imgElement.complete,
      src: imgElement.src
    };
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      // Limpar cache de preload
      this.preloadCache.clear();
      
      log.info('🧹 ImageHandler limpo');
    } catch (error) {
      log.error('Erro ao limpar ImageHandler:', error);
    }
  }
}

module.exports = ImageHandler;