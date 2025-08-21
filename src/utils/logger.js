/**
 * Logger - Sistema de logs avançado
 * Utiliza electron-log com configurações otimizadas
 */

const log = require('electron-log');
const path = require('path');
const { app } = require('electron');
const fs = require('fs');

class Logger {
  constructor() {
    this.isInitialized = false;
    this.loggers = new Map();
    this.rotationTimer = null;
  }

  /**
   * Obter instância singleton
   */
  static getInstance() {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  /**
   * Criar logger específico
   */
  static create(name = 'main') {
    try {
      const instance = Logger.getInstance();
      
      if (!instance.isInitialized) {
        instance.initialize();
      }

      return instance.getLogger(name);
    } catch (error) {
      // Fallback para console se houver erro no logger
      console.error('Erro ao criar logger, usando console como fallback:', error);
      return console;
    }
  }

  /**
   * Inicializar sistema de logs
   */
  initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      const isDev = process.env.NODE_ENV === 'development';
      const logDir = this.getLogDirectory();

      // Configurações básicas
      log.transports.console.level = isDev ? 'debug' : 'info';
      log.transports.console.format = this.getConsoleFormat();

      // Configurar transporte de arquivo
      log.transports.file.level = 'debug';
      log.transports.file.format = this.getFileFormat();
      log.transports.file.maxSize = 10 * 1024 * 1024; // 10MB
      log.transports.file.archiveLog = (file) => {
        file.path = file.path.replace(/\.log$/, `-${Date.now()}.log`);
      };

      // Definir diretório de logs
      log.transports.file.resolvePathFn = (variables) => {
        return path.join(logDir, `${variables.fileName || 'cms-player'}.log`);
      };

      // Configurar captura de erros
      this.setupErrorCapture();

      // Configurar rotação automática
      this.setupLogRotation();

      // Configurar limpeza automática
      this.setupLogCleanup();

      this.isInitialized = true;
      log.info('🔧 Sistema de logs inicializado');

    } catch (error) {
      console.error('❌ Erro ao inicializar logger:', error);
      throw error;
    }
  }

  /**
   * Obter logger específico
   */
  getLogger(name) {
    if (this.loggers.has(name)) {
      return this.loggers.get(name);
    }

    // Criar logger específico
    const logger = log.scope(name);
    
    // Configurar transporte específico para este logger
    if (name !== 'main' && logger.transports && logger.transports.file) {
      const logDir = this.getLogDirectory();
      const logPath = path.join(logDir, `${name}.log`);
      
      // Configurar arquivo específico se necessário
      logger.transports.file.resolvePathFn = () => logPath;
    }

    // Adicionar métodos customizados
    this.enhanceLogger(logger, name);

    this.loggers.set(name, logger);
    return logger;
  }

  /**
   * Melhorar logger com métodos customizados
   */
  enhanceLogger(logger, name) {
    // Método para performance timing
    logger.time = (label) => {
      const start = Date.now();
      logger.debug(`⏱️ [${label}] Iniciado`);
      
      return {
        end: () => {
          const duration = Date.now() - start;
          logger.debug(`⏱️ [${label}] Concluído em ${duration}ms`);
          return duration;
        }
      };
    };

    // Método para logs estruturados
    logger.structured = (level, message, data) => {
      const logData = {
        timestamp: new Date().toISOString(),
        logger: name,
        message,
        ...data
      };
      
      logger[level](JSON.stringify(logData));
    };

    // Método para logs de memória
    logger.memory = (context = '') => {
      if (process.memoryUsage) {
        const memory = process.memoryUsage();
        logger.debug(`💾 Memória ${context}:`, {
          heapUsed: Math.round(memory.heapUsed / 1024 / 1024) + 'MB',
          heapTotal: Math.round(memory.heapTotal / 1024 / 1024) + 'MB',
          rss: Math.round(memory.rss / 1024 / 1024) + 'MB',
          external: Math.round(memory.external / 1024 / 1024) + 'MB'
        });
      }
    };

    // Método para logs de performance
    logger.performance = (operation, duration, details = {}) => {
      const level = duration > 1000 ? 'warn' : 'debug';
      logger[level](`⚡ Performance: ${operation} (${duration}ms)`, details);
    };

    // Método para logs de erro com stack trace
    logger.exception = (error, context = '') => {
      logger.error(`💥 Exceção ${context}:`, {
        message: error.message,
        stack: error.stack,
        name: error.name,
        code: error.code
      });
    };
  }

  /**
   * Obter diretório de logs
   */
  getLogDirectory() {
    let logDir;

    try {
      logDir = path.join(app.getPath('logs'), 'cms-player-v3');
    } catch (error) {
      // Fallback se app não estiver disponível
      const os = require('os');
      logDir = path.join(os.tmpdir(), 'cms-player-v3-logs');
    }

    // Criar diretório se não existir
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    return logDir;
  }

  /**
   * Formato do console
   */
  getConsoleFormat() {
    return '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] [{processType}] {text}';
  }

  /**
   * Formato do arquivo
   */
  getFileFormat() {
    return '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] [{processType}] {scope} {text}';
  }

  /**
   * Configurar captura de erros
   */
  setupErrorCapture() {
    // Capturar erros não tratados
    process.on('uncaughtException', (error) => {
      log.error('💥 Erro não capturado:', {
        message: error.message,
        stack: error.stack,
        name: error.name
      });
      
      // Em produção, tentar continuar
      if (process.env.NODE_ENV !== 'development') {
        setTimeout(() => {
          log.warn('Tentando continuar após erro não capturado...');
        }, 1000);
      }
    });

    // Capturar promises rejeitadas
    process.on('unhandledRejection', (reason, promise) => {
      log.error('💥 Promise rejeitada não tratada:', {
        reason: reason?.message || reason,
        stack: reason?.stack,
        promise: promise.toString()
      });
    });

    // Avisos de deprecação
    process.on('warning', (warning) => {
      log.warn('⚠️ Aviso do Node.js:', {
        name: warning.name,
        message: warning.message,
        stack: warning.stack
      });
    });
  }

  /**
   * Configurar rotação de logs
   */
  setupLogRotation() {
    const rotateInterval = 24 * 60 * 60 * 1000; // 24 horas

    this.rotationTimer = setInterval(() => {
      try {
        this.rotateLogs();
      } catch (error) {
        log.error('Erro na rotação de logs:', error);
      }
    }, rotateInterval);
  }

  /**
   * Rotacionar logs
   */
  rotateLogs() {
    const logDir = this.getLogDirectory();
    const files = fs.readdirSync(logDir);
    
    files.forEach(file => {
      if (file.endsWith('.log') && !file.includes('-')) {
        const filePath = path.join(logDir, file);
        const stat = fs.statSync(filePath);
        const age = Date.now() - stat.mtime.getTime();
        
        // Rotacionar arquivos mais antigos que 1 dia
        if (age > 24 * 60 * 60 * 1000) {
          const newName = file.replace('.log', `-${Date.now()}.log`);
          const newPath = path.join(logDir, newName);
          
          fs.renameSync(filePath, newPath);
          log.info(`Log rotacionado: ${file} -> ${newName}`);
        }
      }
    });
  }

  /**
   * Configurar limpeza automática
   */
  setupLogCleanup() {
    const cleanupInterval = 7 * 24 * 60 * 60 * 1000; // 7 dias

    setTimeout(() => {
      setInterval(() => {
        try {
          this.cleanOldLogs();
        } catch (error) {
          log.error('Erro na limpeza de logs:', error);
        }
      }, cleanupInterval);
    }, 60000); // Aguardar 1 minuto antes do primeiro cleanup
  }

  /**
   * Limpar logs antigos
   */
  cleanOldLogs() {
    const logDir = this.getLogDirectory();
    const files = fs.readdirSync(logDir);
    const maxAge = 30 * 24 * 60 * 60 * 1000; // 30 dias
    let cleanedCount = 0;

    files.forEach(file => {
      const filePath = path.join(logDir, file);
      const stat = fs.statSync(filePath);
      const age = Date.now() - stat.mtime.getTime();

      if (age > maxAge) {
        fs.unlinkSync(filePath);
        cleanedCount++;
      }
    });

    if (cleanedCount > 0) {
      log.info(`🧹 ${cleanedCount} logs antigos removidos`);
    }
  }

  /**
   * Obter estatísticas dos logs
   */
  getLogStats() {
    try {
      const logDir = this.getLogDirectory();
      const files = fs.readdirSync(logDir);
      
      let totalSize = 0;
      let fileCount = 0;
      let oldestFile = null;
      let newestFile = null;

      files.forEach(file => {
        if (file.endsWith('.log')) {
          const filePath = path.join(logDir, file);
          const stat = fs.statSync(filePath);
          
          totalSize += stat.size;
          fileCount++;

          if (!oldestFile || stat.mtime < oldestFile.mtime) {
            oldestFile = { name: file, mtime: stat.mtime };
          }

          if (!newestFile || stat.mtime > newestFile.mtime) {
            newestFile = { name: file, mtime: stat.mtime };
          }
        }
      });

      return {
        directory: logDir,
        fileCount,
        totalSize: Math.round(totalSize / 1024 / 1024 * 100) / 100, // MB
        oldestFile: oldestFile?.name,
        newestFile: newestFile?.name
      };
    } catch (error) {
      return { error: error.message };
    }
  }

  /**
   * Limpar todos os logs
   */
  clearAllLogs() {
    try {
      const logDir = this.getLogDirectory();
      const files = fs.readdirSync(logDir);
      let cleanedCount = 0;

      files.forEach(file => {
        if (file.endsWith('.log')) {
          const filePath = path.join(logDir, file);
          fs.unlinkSync(filePath);
          cleanedCount++;
        }
      });

      log.info(`🧹 Todos os logs limpos (${cleanedCount} arquivos)`);
      return cleanedCount;
    } catch (error) {
      log.error('Erro ao limpar logs:', error);
      throw error;
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      if (this.rotationTimer) {
        clearInterval(this.rotationTimer);
        this.rotationTimer = null;
      }

      this.loggers.clear();
      this.isInitialized = false;
      
      log.info('🧹 Sistema de logs limpo');
    } catch (error) {
      console.error('Erro ao limpar sistema de logs:', error);
    }
  }
}

module.exports = Logger;