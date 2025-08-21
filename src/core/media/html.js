/**
 * HTML Handler - Reprodução segura de conteúdo HTML
 * Sandbox de segurança e controle de recursos
 */

const Logger = require('../../utils/logger');

const log = Logger.create('media-html');

class HtmlHandler {
  constructor() {
    this.isInitialized = false;
    
    // Configurações de segurança
    this.allowedTags = ['div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 
                       'img', 'video', 'audio', 'iframe', 'canvas', 'svg', 'table', 
                       'tr', 'td', 'th', 'ul', 'ol', 'li', 'a', 'b', 'i', 'strong', 
                       'em', 'br', 'hr'];
    
    this.sandboxAttributes = [
      'allow-same-origin',
      'allow-scripts', 
      'allow-forms',
      'allow-modals'
    ];
    
    this.loadTimeout = 30000; // 30 segundos
    this.maxFileSize = 5 * 1024 * 1024; // 5MB
    
    // Cache de conteúdo HTML
    this.htmlCache = new Map();
    this.maxCacheSize = 10;
  }

  /**
   * Inicializar handler de HTML
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('📄 Inicializando handler de HTML...');

      // Configurar CSP (Content Security Policy)
      this.setupContentSecurityPolicy();

      // Configurar sanitização
      this.setupSanitization();

      this.isInitialized = true;
      log.info('✅ Handler de HTML inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar handler de HTML:', error);
      throw error;
    }
  }

  /**
   * Configurar Content Security Policy
   */
  setupContentSecurityPolicy() {
    try {
      // CSP básico para conteúdo HTML
      this.cspRules = [
        "default-src 'self' 'unsafe-inline' 'unsafe-eval'",
        "img-src 'self' data: https:",
        "media-src 'self' https:",
        "font-src 'self' data: https:",
        "connect-src 'self' https:",
        "frame-src 'self' https:"
      ].join('; ');

    } catch (error) {
      log.warn('Erro ao configurar CSP:', error);
    }
  }

  /**
   * Configurar sanitização HTML
   */
  setupSanitization() {
    // Configurações de sanitização básica
    this.sanitizeConfig = {
      allowedTags: this.allowedTags,
      allowedAttributes: {
        '*': ['class', 'id', 'style', 'data-*'],
        'img': ['src', 'alt', 'width', 'height'],
        'video': ['src', 'controls', 'autoplay', 'loop', 'muted', 'width', 'height'],
        'audio': ['src', 'controls', 'autoplay', 'loop', 'muted'],
        'iframe': ['src', 'width', 'height', 'frameborder', 'allowfullscreen'],
        'a': ['href', 'target', 'rel'],
        'canvas': ['width', 'height']
      },
      allowedSchemes: ['http', 'https', 'data', 'blob'],
      transformTags: {
        'script': 'div', // Transformar scripts em divs
        'object': 'div',
        'embed': 'div'
      }
    };
  }

  /**
   * Criar elemento HTML
   */
  async createElement(mediaData) {
    try {
      if (!mediaData.url) {
        throw new Error('URL do HTML não fornecida');
      }

      log.debug('📄 Criando elemento HTML:', mediaData.name || mediaData.url);

      // Verificar se é URL local ou remota
      const isLocalFile = mediaData.url.startsWith('file://') || 
                         mediaData.url.startsWith('/') ||
                         !mediaData.url.includes('://');

      let htmlElement;

      if (isLocalFile) {
        // Criar div para conteúdo local
        htmlElement = await this.createLocalHtmlElement(mediaData);
      } else {
        // Criar iframe para conteúdo remoto
        htmlElement = await this.createRemoteHtmlElement(mediaData);
      }

      // Configurar classes
      htmlElement.className = 'media-html';
      
      // Adicionar método de limpeza personalizado
      htmlElement.destroy = () => {
        this.cleanupHtmlElement(htmlElement);
      };

      return htmlElement;

    } catch (error) {
      log.error('Erro ao criar elemento HTML:', error);
      throw error;
    }
  }

  /**
   * Criar elemento para HTML local
   */
  async createLocalHtmlElement(mediaData) {
    try {
      // Carregar conteúdo HTML
      const htmlContent = await this.loadHtmlContent(mediaData.url);
      
      // Criar container div
      const htmlElement = document.createElement('div');
      htmlElement.className = 'html-content-container';
      
      // Sanitizar e inserir conteúdo
      const sanitizedContent = this.sanitizeHtml(htmlContent);
      htmlElement.innerHTML = sanitizedContent;
      
      // Processar scripts inline se necessário
      await this.processInlineScripts(htmlElement);
      
      // Configurar CSS scoping
      this.setupCssScoping(htmlElement);
      
      return htmlElement;

    } catch (error) {
      log.error('Erro ao criar elemento HTML local:', error);
      throw error;
    }
  }

  /**
   * Criar elemento para HTML remoto
   */
  async createRemoteHtmlElement(mediaData) {
    try {
      // Criar iframe sandboxed
      const iframeElement = document.createElement('iframe');
      
      // Configurar sandbox de segurança
      iframeElement.sandbox = this.sandboxAttributes.join(' ');
      
      // Configurar atributos
      iframeElement.src = mediaData.url;
      iframeElement.width = '100%';
      iframeElement.height = '100%';
      iframeElement.frameBorder = '0';
      iframeElement.allowFullscreen = true;
      
      // Configurar loading
      iframeElement.loading = 'eager';
      
      // Aguardar carregamento
      await this.waitForIframeLoad(iframeElement);
      
      return iframeElement;

    } catch (error) {
      log.error('Erro ao criar iframe HTML:', error);
      throw error;
    }
  }

  /**
   * Carregar conteúdo HTML
   */
  async loadHtmlContent(url) {
    try {
      // Verificar cache primeiro
      if (this.htmlCache.has(url)) {
        log.debug('🎯 HTML encontrado no cache');
        return this.htmlCache.get(url);
      }

      log.debug('📥 Carregando HTML:', url);

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      // Verificar tamanho do conteúdo
      const contentLength = response.headers.get('content-length');
      if (contentLength && parseInt(contentLength) > this.maxFileSize) {
        throw new Error('Arquivo HTML muito grande');
      }

      const htmlContent = await response.text();

      // Adicionar ao cache
      this.addToCache(url, htmlContent);

      return htmlContent;

    } catch (error) {
      log.error('Erro ao carregar HTML:', error);
      throw error;
    }
  }

  /**
   * Sanitizar HTML
   */
  sanitizeHtml(htmlContent) {
    try {
      // Implementação básica de sanitização
      // Em produção, considere usar uma biblioteca como DOMPurify
      
      // Remover scripts perigosos
      let sanitized = htmlContent
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/javascript:/gi, '')
        .replace(/on\w+\s*=/gi, ''); // Remove event handlers inline
      
      // Substituir tags perigosas
      Object.entries(this.sanitizeConfig.transformTags).forEach(([tag, replacement]) => {
        const regex = new RegExp(`<${tag}[^>]*>`, 'gi');
        sanitized = sanitized.replace(regex, `<${replacement}>`);
        sanitized = sanitized.replace(new RegExp(`</${tag}>`, 'gi'), `</${replacement}>`);
      });
      
      return sanitized;

    } catch (error) {
      log.error('Erro na sanitização HTML:', error);
      return '<div class="error">Erro ao processar HTML</div>';
    }
  }

  /**
   * Processar scripts inline seguros
   */
  async processInlineScripts(htmlElement) {
    try {
      // Encontrar divs que eram scripts originalmente (após sanitização)
      const scriptDivs = htmlElement.querySelectorAll('div[data-original-script]');
      
      scriptDivs.forEach(div => {
        // Processar apenas scripts seguros (como animações CSS)
        const scriptContent = div.textContent;
        
        if (this.isScriptSafe(scriptContent)) {
          // Recriar como script se for seguro
          const script = document.createElement('script');
          script.textContent = scriptContent;
          div.parentNode.replaceChild(script, div);
        }
      });

    } catch (error) {
      log.warn('Erro ao processar scripts inline:', error);
    }
  }

  /**
   * Verificar se script é seguro
   */
  isScriptSafe(scriptContent) {
    // Lista de palavras-chave perigosas
    const dangerousKeywords = [
      'eval', 'Function', 'setInterval', 'setTimeout',
      'document.write', 'document.cookie', 'localStorage',
      'sessionStorage', 'XMLHttpRequest', 'fetch',
      'window.open', 'location.href'
    ];

    return !dangerousKeywords.some(keyword => 
      scriptContent.toLowerCase().includes(keyword.toLowerCase())
    );
  }

  /**
   * Configurar CSS scoping
   */
  setupCssScoping(htmlElement) {
    try {
      // Adicionar prefixo CSS para evitar conflitos
      const styles = htmlElement.querySelectorAll('style');
      
      styles.forEach(style => {
        const cssContent = style.textContent;
        const scopedCss = this.scopeCss(cssContent, '.html-content-container');
        style.textContent = scopedCss;
      });

    } catch (error) {
      log.warn('Erro no CSS scoping:', error);
    }
  }

  /**
   * Aplicar escopo ao CSS
   */
  scopeCss(cssContent, scope) {
    try {
      // Implementação básica de CSS scoping
      return cssContent.replace(/([^{}]+)\s*\{/g, (match, selector) => {
        // Não aplicar escopo a seletores já específicos ou at-rules
        if (selector.trim().startsWith('@') || selector.includes(scope)) {
          return match;
        }
        
        const scopedSelector = selector
          .split(',')
          .map(s => `${scope} ${s.trim()}`)
          .join(', ');
        
        return `${scopedSelector} {`;
      });

    } catch (error) {
      log.warn('Erro no escopo CSS:', error);
      return cssContent;
    }
  }

  /**
   * Aguardar carregamento do iframe
   */
  waitForIframeLoad(iframeElement) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timeout no carregamento do iframe'));
      }, this.loadTimeout);

      const onLoad = () => {
        clearTimeout(timeout);
        log.debug('✅ Iframe carregado com sucesso');
        resolve();
      };

      const onError = () => {
        clearTimeout(timeout);
        reject(new Error('Erro no carregamento do iframe'));
      };

      iframeElement.addEventListener('load', onLoad, { once: true });
      iframeElement.addEventListener('error', onError, { once: true });
    });
  }

  /**
   * Preparar elemento para exibição
   */
  async prepareElement(htmlElement, mediaData) {
    try {
      // Aguardar recursos externos se necessário
      if (htmlElement.tagName === 'IFRAME') {
        await this.waitForIframeReady(htmlElement);
      } else {
        await this.waitForImagesLoad(htmlElement);
      }

      // Aplicar configurações específicas
      this.applyDisplaySettings(htmlElement, mediaData);

      log.debug('✅ Elemento HTML preparado');

    } catch (error) {
      log.error('Erro ao preparar elemento HTML:', error);
      throw error;
    }
  }

  /**
   * Aguardar iframe estar pronto
   */
  waitForIframeReady(iframeElement) {
    return new Promise((resolve) => {
      // Timeout menor para não travar a reprodução
      const timeout = setTimeout(resolve, 2000);

      try {
        iframeElement.onload = () => {
          clearTimeout(timeout);
          resolve();
        };
      } catch (error) {
        clearTimeout(timeout);
        resolve();
      }
    });
  }

  /**
   * Aguardar carregamento de imagens no HTML
   */
  waitForImagesLoad(htmlElement) {
    return new Promise((resolve) => {
      const images = htmlElement.querySelectorAll('img');
      
      if (images.length === 0) {
        resolve();
        return;
      }

      let loadedImages = 0;
      const totalImages = images.length;
      
      // Timeout para não esperar indefinidamente
      const timeout = setTimeout(() => {
        resolve();
      }, 5000);

      const onImageLoad = () => {
        loadedImages++;
        if (loadedImages >= totalImages) {
          clearTimeout(timeout);
          resolve();
        }
      };

      images.forEach(img => {
        if (img.complete) {
          onImageLoad();
        } else {
          img.addEventListener('load', onImageLoad, { once: true });
          img.addEventListener('error', onImageLoad, { once: true });
        }
      });
    });
  }

  /**
   * Aplicar configurações de exibição
   */
  applyDisplaySettings(htmlElement, mediaData) {
    try {
      // Configurar overflow se necessário
      if (htmlElement.tagName === 'DIV') {
        htmlElement.style.overflow = 'auto';
        htmlElement.style.width = '100%';
        htmlElement.style.height = '100%';
      }

      // Configurar zoom se especificado
      if (mediaData.zoom && mediaData.zoom !== 1) {
        htmlElement.style.zoom = mediaData.zoom;
      }

    } catch (error) {
      log.warn('Erro ao aplicar configurações de exibição:', error);
    }
  }

  /**
   * Adicionar ao cache
   */
  addToCache(url, content) {
    try {
      // Verificar limite do cache
      if (this.htmlCache.size >= this.maxCacheSize) {
        const firstKey = this.htmlCache.keys().next().value;
        this.htmlCache.delete(firstKey);
      }

      this.htmlCache.set(url, content);
      log.debug('💾 HTML adicionado ao cache:', url);

    } catch (error) {
      log.warn('Erro ao adicionar ao cache:', error);
    }
  }

  /**
   * Limpar elemento HTML
   */
  cleanupHtmlElement(htmlElement) {
    try {
      if (htmlElement.tagName === 'IFRAME') {
        // Limpar iframe
        htmlElement.src = 'about:blank';
      } else {
        // Limpar conteúdo div
        htmlElement.innerHTML = '';
      }

      // Remover event listeners se necessário
      const elements = htmlElement.querySelectorAll('*');
      elements.forEach(el => {
        const clone = el.cloneNode(true);
        el.parentNode?.replaceChild(clone, el);
      });

      log.debug('🧹 Elemento HTML limpo');

    } catch (error) {
      log.error('Erro ao limpar elemento HTML:', error);
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      // Limpar cache HTML
      this.htmlCache.clear();
      
      log.info('🧹 HtmlHandler limpo');
    } catch (error) {
      log.error('Erro ao limpar HtmlHandler:', error);
    }
  }
}

module.exports = HtmlHandler;