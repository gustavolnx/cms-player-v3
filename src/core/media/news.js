/**
 * News Handler - Reprodução de conteúdo RSS e notícias
 * Sistema otimizado para portais de notícias e feeds
 */

const Logger = require('../../utils/logger');

const log = Logger.create('media-news');

class NewsHandler {
  constructor() {
    this.isInitialized = false;
    
    // Configurações
    this.loadTimeout = 15000; // 15 segundos para notícias
    this.refreshInterval = 5 * 60 * 1000; // 5 minutos
    this.maxCacheAge = 10 * 60 * 1000; // 10 minutos
    
    // Cache de conteúdo
    this.newsCache = new Map();
    this.feedCache = new Map();
    
    // Configurações de exibição
    this.defaultTemplate = 'modern';
    this.animationSpeed = 'normal';
    
    // Templates de layout
    this.templates = {
      modern: this.modernTemplate,
      classic: this.classicTemplate,
      minimal: this.minimalTemplate,
      ticker: this.tickerTemplate
    };
  }

  /**
   * Inicializar handler de notícias
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('📰 Inicializando handler de notícias...');

      // Configurar templates CSS
      this.setupNewsStyles();

      // Configurar interceptação de erros
      this.setupErrorHandling();

      this.isInitialized = true;
      log.info('✅ Handler de notícias inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar handler de notícias:', error);
      throw error;
    }
  }

  /**
   * Configurar estilos CSS para notícias
   */
  setupNewsStyles() {
    const styles = `
      <style id="news-handler-styles">
        .media-news {
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
          color: white;
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        }
        
        .news-container {
          width: 100%;
          height: 100%;
          position: relative;
          display: flex;
          flex-direction: column;
        }
        
        .news-header {
          background: rgba(0, 0, 0, 0.3);
          padding: 20px;
          text-align: center;
          border-bottom: 2px solid rgba(255, 255, 255, 0.2);
        }
        
        .news-title {
          font-size: 2.5em;
          font-weight: bold;
          margin: 0;
          text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
        }
        
        .news-subtitle {
          font-size: 1.2em;
          opacity: 0.9;
          margin-top: 10px;
        }
        
        .news-content {
          flex: 1;
          padding: 30px;
          overflow-y: auto;
        }
        
        .news-item {
          background: rgba(255, 255, 255, 0.1);
          margin-bottom: 20px;
          padding: 20px;
          border-radius: 10px;
          border-left: 4px solid #FFD700;
          animation: slideIn 0.8s ease-out;
        }
        
        .news-item:nth-child(even) {
          border-left-color: #FF6B6B;
        }
        
        .news-item-title {
          font-size: 1.5em;
          font-weight: bold;
          margin-bottom: 10px;
          line-height: 1.3;
        }
        
        .news-item-summary {
          font-size: 1.1em;
          line-height: 1.5;
          opacity: 0.9;
        }
        
        .news-item-meta {
          margin-top: 15px;
          font-size: 0.9em;
          opacity: 0.7;
          display: flex;
          justify-content: space-between;
        }
        
        .news-footer {
          background: rgba(0, 0, 0, 0.3);
          padding: 15px;
          text-align: center;
          font-size: 1em;
        }
        
        .news-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          height: 100%;
          flex-direction: column;
        }
        
        .news-loading-spinner {
          width: 50px;
          height: 50px;
          border: 5px solid rgba(255, 255, 255, 0.3);
          border-top: 5px solid white;
          border-radius: 50%;
          animation: spin 1s linear infinite;
          margin-bottom: 20px;
        }
        
        .news-error {
          display: flex;
          align-items: center;
          justify-content: center;
          height: 100%;
          flex-direction: column;
          background: linear-gradient(135deg, #c62d42 0%, #8b0000 100%);
        }
        
        .news-error-icon {
          font-size: 4em;
          margin-bottom: 20px;
        }
        
        @keyframes slideIn {
          from { transform: translateX(-100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        
        /* Template específicos */
        .template-ticker .news-content {
          padding: 0;
          display: flex;
          align-items: center;
        }
        
        .template-ticker .news-ticker {
          white-space: nowrap;
          animation: scroll-left 30s linear infinite;
          font-size: 1.5em;
          padding-left: 100%;
        }
        
        @keyframes scroll-left {
          from { transform: translateX(100%); }
          to { transform: translateX(-100%); }
        }
      </style>
    `;

    // Inserir estilos no head se não existirem
    if (!document.getElementById('news-handler-styles')) {
      document.head.insertAdjacentHTML('beforeend', styles);
    }
  }

  /**
   * Configurar tratamento de erros
   */
  setupErrorHandling() {
    // Configurar timeout global para requests
    this.requestTimeout = this.loadTimeout;
  }

  /**
   * Criar elemento de notícias
   */
  async createElement(mediaData) {
    try {
      if (!mediaData.url && !mediaData.newsConfig) {
        throw new Error('URL ou configuração de notícias não fornecida');
      }

      log.debug('📰 Criando elemento de notícias:', mediaData.name || mediaData.url);

      // Criar container principal
      const newsElement = document.createElement('div');
      newsElement.className = 'media-news';

      // Mostrar loading inicial
      this.showLoading(newsElement);

      // Carregar conteúdo baseado no tipo
      let newsData;
      if (mediaData.type === 'rss') {
        newsData = await this.loadRssContent(mediaData);
      } else if (mediaData.type === 'news') {
        newsData = await this.loadNewsContent(mediaData);
      } else {
        // Fallback para URL direta
        newsData = await this.loadDirectContent(mediaData);
      }

      // Renderizar conteúdo
      await this.renderNewsContent(newsElement, newsData, mediaData);

      // Adicionar método de limpeza
      newsElement.destroy = () => {
        this.cleanupNewsElement(newsElement);
      };

      return newsElement;

    } catch (error) {
      log.error('Erro ao criar elemento de notícias:', error);
      return this.createErrorElement(error, mediaData);
    }
  }

  /**
   * Carregar conteúdo RSS
   */
  async loadRssContent(mediaData) {
    try {
      const cacheKey = `rss-${mediaData.rssId || mediaData.url}`;
      
      // Verificar cache
      const cached = this.feedCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < this.maxCacheAge) {
        log.debug('🎯 RSS encontrado no cache');
        return cached.data;
      }

      log.debug('📥 Carregando RSS:', mediaData.url);

      // Fazer request para o RSS
      const response = await this.fetchWithTimeout(mediaData.url);
      const rssText = await response.text();

      // Parse do RSS/XML
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(rssText, 'text/xml');

      // Extrair dados do RSS
      const newsData = this.parseRssXml(xmlDoc);
      newsData.source = mediaData.name || 'RSS Feed';
      newsData.type = 'rss';

      // Adicionar ao cache
      this.feedCache.set(cacheKey, {
        data: newsData,
        timestamp: Date.now()
      });

      return newsData;

    } catch (error) {
      log.error('Erro ao carregar RSS:', error);
      throw new Error('Falha ao carregar feed RSS');
    }
  }

  /**
   * Carregar conteúdo de notícias (Gustavo RSS)
   */
  async loadNewsContent(mediaData) {
    try {
      const cacheKey = `news-${JSON.stringify(mediaData.newsConfig)}`;
      
      // Verificar cache
      const cached = this.newsCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < this.maxCacheAge) {
        log.debug('🎯 Notícias encontradas no cache');
        return cached.data;
      }

      log.debug('📥 Carregando notícias:', mediaData.newsConfig);

      // Fazer request para o portal de notícias
      const response = await this.fetchWithTimeout(mediaData.url);
      const html = await response.text();

      // Extrair notícias do HTML
      const newsData = this.parseNewsHtml(html, mediaData.newsConfig);
      newsData.source = mediaData.name || 'Portal de Notícias';
      newsData.type = 'news';

      // Adicionar ao cache
      this.newsCache.set(cacheKey, {
        data: newsData,
        timestamp: Date.now()
      });

      return newsData;

    } catch (error) {
      log.error('Erro ao carregar notícias:', error);
      throw new Error('Falha ao carregar portal de notícias');
    }
  }

  /**
   * Carregar conteúdo direto
   */
  async loadDirectContent(mediaData) {
    try {
      const response = await this.fetchWithTimeout(mediaData.url);
      const contentType = response.headers.get('content-type');

      if (contentType?.includes('xml') || contentType?.includes('rss')) {
        const rssText = await response.text();
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(rssText, 'text/xml');
        return this.parseRssXml(xmlDoc);
      } else {
        const html = await response.text();
        return this.parseNewsHtml(html);
      }

    } catch (error) {
      log.error('Erro ao carregar conteúdo direto:', error);
      throw error;
    }
  }

  /**
   * Fazer request com timeout
   */
  fetchWithTimeout(url) {
    return Promise.race([
      fetch(url, {
        method: 'GET',
        headers: {
          'Accept': 'application/rss+xml, application/xml, text/xml, text/html',
          'User-Agent': 'CMS-Player-V3/3.0.0'
        }
      }),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Timeout na requisição')), this.requestTimeout);
      })
    ]);
  }

  /**
   * Parse de RSS XML
   */
  parseRssXml(xmlDoc) {
    try {
      const items = [];
      const channel = xmlDoc.querySelector('channel') || xmlDoc.querySelector('feed');
      
      if (!channel) {
        throw new Error('Formato RSS inválido');
      }

      // Extrair informações do canal
      const channelTitle = channel.querySelector('title')?.textContent || 'RSS Feed';
      const channelDescription = channel.querySelector('description')?.textContent || '';

      // Extrair itens
      const itemNodes = xmlDoc.querySelectorAll('item, entry');
      
      itemNodes.forEach(item => {
        try {
          const title = item.querySelector('title')?.textContent?.trim();
          const description = item.querySelector('description, summary')?.textContent?.trim();
          const link = item.querySelector('link')?.textContent?.trim() || 
                      item.querySelector('link')?.getAttribute('href');
          const pubDate = item.querySelector('pubDate, published, updated')?.textContent;

          if (title) {
            items.push({
              title,
              summary: this.cleanHtml(description) || 'Sem resumo disponível',
              link,
              date: pubDate ? new Date(pubDate) : new Date(),
              source: channelTitle
            });
          }
        } catch (error) {
          log.debug('Erro ao processar item RSS:', error);
        }
      });

      return {
        title: channelTitle,
        description: channelDescription,
        items: items.slice(0, 10), // Limitar a 10 itens
        lastUpdated: new Date()
      };

    } catch (error) {
      log.error('Erro no parse RSS:', error);
      throw error;
    }
  }

  /**
   * Parse de HTML de notícias
   */
  parseNewsHtml(html, newsConfig) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      
      // Tentar extrair notícias usando seletores comuns
      const selectors = [
        'article h2, article h3',
        '.news-item h2, .news-item h3',
        '.post-title, .entry-title',
        'h2 a, h3 a',
        '.headline, .title'
      ];

      const items = [];
      
      for (const selector of selectors) {
        const headlines = doc.querySelectorAll(selector);
        
        headlines.forEach(headline => {
          try {
            const title = headline.textContent?.trim();
            if (title && title.length > 10) {
              // Tentar encontrar resumo próximo
              let summary = '';
              const parent = headline.closest('article, .news-item, .post');
              if (parent) {
                const summaryEl = parent.querySelector('p, .summary, .excerpt');
                summary = summaryEl?.textContent?.trim() || '';
              }

              // Tentar encontrar link
              let link = '';
              if (headline.tagName === 'A') {
                link = headline.href;
              } else {
                const linkEl = headline.querySelector('a') || 
                            headline.parentElement.querySelector('a');
                link = linkEl?.href || '';
              }

              items.push({
                title,
                summary: this.cleanHtml(summary).substring(0, 200) || 'Clique para ler mais...',
                link,
                date: new Date(),
                source: doc.title || 'Portal de Notícias'
              });
            }
          } catch (error) {
            log.debug('Erro ao processar headline:', error);
          }
        });

        if (items.length >= 5) break; // Parar quando tiver itens suficientes
      }

      return {
        title: doc.title || 'Notícias',
        description: 'Últimas notícias',
        items: items.slice(0, 8), // Limitar a 8 itens
        lastUpdated: new Date()
      };

    } catch (error) {
      log.error('Erro no parse HTML:', error);
      throw error;
    }
  }

  /**
   * Limpar HTML de strings
   */
  cleanHtml(html) {
    if (!html) return '';
    
    return html
      .replace(/<[^>]*>/g, '') // Remove tags HTML
      .replace(/\s+/g, ' ')     // Normaliza espaços
      .trim();
  }

  /**
   * Renderizar conteúdo de notícias
   */
  async renderNewsContent(newsElement, newsData, mediaData) {
    try {
      const template = mediaData.template || this.defaultTemplate;
      const templateFn = this.templates[template] || this.templates.modern;

      const html = templateFn.call(this, newsData);
      newsElement.innerHTML = html;
      
      // Adicionar classe do template
      newsElement.classList.add(`template-${template}`);

      // Configurar animações se necessário
      if (template === 'ticker') {
        this.setupTickerAnimation(newsElement);
      }

      log.debug('✅ Conteúdo de notícias renderizado');

    } catch (error) {
      log.error('Erro ao renderizar notícias:', error);
      throw error;
    }
  }

  /**
   * Template moderno
   */
  modernTemplate(newsData) {
    const items = newsData.items.map(item => `
      <div class="news-item">
        <div class="news-item-title">${this.escapeHtml(item.title)}</div>
        <div class="news-item-summary">${this.escapeHtml(item.summary)}</div>
        <div class="news-item-meta">
          <span class="news-item-source">${this.escapeHtml(item.source || newsData.title)}</span>
          <span class="news-item-date">${this.formatDate(item.date)}</span>
        </div>
      </div>
    `).join('');

    return `
      <div class="news-container">
        <div class="news-header">
          <h1 class="news-title">${this.escapeHtml(newsData.title)}</h1>
          <div class="news-subtitle">Atualizado: ${this.formatDate(newsData.lastUpdated)}</div>
        </div>
        <div class="news-content">
          ${items}
        </div>
        <div class="news-footer">
          📰 ${newsData.items.length} notícias • CMS Player V3
        </div>
      </div>
    `;
  }

  /**
   * Template clássico
   */
  classicTemplate(newsData) {
    // Implementação similar ao moderno com estilo diferente
    return this.modernTemplate(newsData);
  }

  /**
   * Template mínimo
   */
  minimalTemplate(newsData) {
    const items = newsData.items.slice(0, 3).map(item => `
      <div class="news-item">
        <div class="news-item-title">${this.escapeHtml(item.title)}</div>
        <div class="news-item-summary">${this.escapeHtml(item.summary.substring(0, 100))}...</div>
      </div>
    `).join('');

    return `
      <div class="news-container">
        <div class="news-header">
          <h1 class="news-title">${this.escapeHtml(newsData.title)}</h1>
        </div>
        <div class="news-content">
          ${items}
        </div>
      </div>
    `;
  }

  /**
   * Template ticker
   */
  tickerTemplate(newsData) {
    const tickerText = newsData.items
      .map(item => item.title)
      .join(' • ');

    return `
      <div class="news-container">
        <div class="news-content">
          <div class="news-ticker">${this.escapeHtml(tickerText)}</div>
        </div>
      </div>
    `;
  }

  /**
   * Mostrar loading
   */
  showLoading(newsElement) {
    newsElement.innerHTML = `
      <div class="news-loading">
        <div class="news-loading-spinner"></div>
        <div>Carregando notícias...</div>
      </div>
    `;
  }

  /**
   * Criar elemento de erro
   */
  createErrorElement(error, mediaData) {
    const errorElement = document.createElement('div');
    errorElement.className = 'media-news news-error';
    errorElement.innerHTML = `
      <div class="news-error-icon">📰</div>
      <div class="news-error-message">Erro ao carregar notícias</div>
      <div class="news-error-details">${this.escapeHtml(error.message)}</div>
    `;
    
    return errorElement;
  }

  /**
   * Configurar animação do ticker
   */
  setupTickerAnimation(newsElement) {
    const ticker = newsElement.querySelector('.news-ticker');
    if (ticker) {
      // Calcular duração baseada no comprimento do texto
      const textLength = ticker.textContent.length;
      const duration = Math.max(20, textLength / 5); // Mínimo 20s
      ticker.style.animationDuration = `${duration}s`;
    }
  }

  /**
   * Preparar elemento para exibição
   */
  async prepareElement(newsElement, mediaData) {
    try {
      // Aguardar renderização completa
      await new Promise(resolve => requestAnimationFrame(resolve));
      
      log.debug('✅ Elemento de notícias preparado');

    } catch (error) {
      log.error('Erro ao preparar elemento de notícias:', error);
      throw error;
    }
  }

  /**
   * Escapar HTML
   */
  escapeHtml(text) {
    if (!text) return '';
    
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Formatar data
   */
  formatDate(date) {
    if (!date) return '';
    
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(date));
    } catch (error) {
      return date.toString();
    }
  }

  /**
   * Limpar elemento de notícias
   */
  cleanupNewsElement(newsElement) {
    try {
      newsElement.innerHTML = '';
      log.debug('🧹 Elemento de notícias limpo');
    } catch (error) {
      log.error('Erro ao limpar elemento de notícias:', error);
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      // Limpar caches
      this.newsCache.clear();
      this.feedCache.clear();
      
      log.info('🧹 NewsHandler limpo');
    } catch (error) {
      log.error('Erro ao limpar NewsHandler:', error);
    }
  }
}

module.exports = NewsHandler;