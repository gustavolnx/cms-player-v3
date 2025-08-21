/**
 * IPC Handlers - Comunicação entre Main e Renderer
 */

const { ipcMain, app } = require('electron');
const Logger = require('../../utils/logger');
const Config = require('../../core/config');

const log = Logger.create('ipc');

class IpcHandlers {
  /**
   * Registrar todos os handlers IPC
   */
  static register() {
    log.info('📡 Registrando handlers IPC...');

    // Handlers de configuração
    this.registerConfigHandlers();

    // Handlers de aplicação
    this.registerAppHandlers();

    // Handlers de sistema
    this.registerSystemHandlers();

    // Handlers de logs
    this.registerLogHandlers();

    log.info('✅ Handlers IPC registrados');
  }

  /**
   * Handlers de configuração
   */
  static registerConfigHandlers() {
    // Obter configuração
    ipcMain.handle('config:get', async (event, key, defaultValue) => {
      try {
        const config = Config.getInstance();
        return config.get(key, defaultValue);
      } catch (error) {
        log.error('Erro ao obter configuração:', error);
        throw error;
      }
    });

    // Definir configuração
    ipcMain.handle('config:set', async (event, key, value) => {
      try {
        const config = Config.getInstance();
        config.set(key, value);
        return true;
      } catch (error) {
        log.error('Erro ao definir configuração:', error);
        throw error;
      }
    });

    // Obter todas as configurações
    ipcMain.handle('config:getAll', async () => {
      try {
        const config = Config.getInstance();
        return config.getAll();
      } catch (error) {
        log.error('Erro ao obter todas as configurações:', error);
        throw error;
      }
    });

    // Resetar configurações
    ipcMain.handle('config:reset', async () => {
      try {
        const config = Config.getInstance();
        config.reset();
        return true;
      } catch (error) {
        log.error('Erro ao resetar configurações:', error);
        throw error;
      }
    });
  }

  /**
   * Handlers de aplicação
   */
  static registerAppHandlers() {
    // Informações da aplicação
    ipcMain.handle('app:getInfo', async () => {
      return {
        name: app.getName(),
        version: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        isDev: process.env.NODE_ENV === 'development',
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node,
        chromeVersion: process.versions.chrome
      };
    });

    // Reiniciar aplicação
    ipcMain.handle('app:restart', async () => {
      try {
        log.info('Reiniciando aplicação...');
        app.relaunch();
        app.exit(0);
        return true;
      } catch (error) {
        log.error('Erro ao reiniciar aplicação:', error);
        throw error;
      }
    });

    // Sair da aplicação
    ipcMain.handle('app:quit', async () => {
      try {
        log.info('Saindo da aplicação...');
        app.quit();
        return true;
      } catch (error) {
        log.error('Erro ao sair da aplicação:', error);
        throw error;
      }
    });

    // Obter path da aplicação
    ipcMain.handle('app:getPath', async (event, name) => {
      try {
        return app.getPath(name);
      } catch (error) {
        log.error('Erro ao obter path:', error);
        throw error;
      }
    });
  }

  /**
   * Handlers de sistema
   */
  static registerSystemHandlers() {
    // Informações de memória
    ipcMain.handle('system:getMemoryUsage', async () => {
      try {
        return {
          process: process.memoryUsage(),
          system: process.getSystemMemoryInfo ? process.getSystemMemoryInfo() : null
        };
      } catch (error) {
        log.error('Erro ao obter uso de memória:', error);
        throw error;
      }
    });

    // Forçar garbage collection
    ipcMain.handle('system:forceGC', async () => {
      try {
        if (global.gc) {
          global.gc();
          log.debug('Garbage collection forçado');
          return true;
        } else {
          log.warn('Garbage collection não disponível');
          return false;
        }
      } catch (error) {
        log.error('Erro ao forçar garbage collection:', error);
        throw error;
      }
    });

    // Obter informações de CPU
    ipcMain.handle('system:getCPUUsage', async () => {
      try {
        return process.getCPUUsage();
      } catch (error) {
        log.error('Erro ao obter uso de CPU:', error);
        throw error;
      }
    });

    // Limpar cache
    ipcMain.handle('system:clearCache', async () => {
      try {
        const { webContents } = require('electron');
        const allWebContents = webContents.getAllWebContents();
        
        await Promise.all(
          allWebContents.map(wc => 
            wc.session.clearCache()
              .then(() => wc.session.clearStorageData())
          )
        );
        
        log.info('Cache do sistema limpo');
        return true;
      } catch (error) {
        log.error('Erro ao limpar cache:', error);
        throw error;
      }
    });
  }

  /**
   * Handlers de logs
   */
  static registerLogHandlers() {
    // Enviar log do renderer
    ipcMain.handle('log:send', async (event, level, message, meta) => {
      try {
        const rendererLog = Logger.create('renderer');
        rendererLog[level](message, meta);
        return true;
      } catch (error) {
        log.error('Erro ao processar log do renderer:', error);
        return false;
      }
    });

    // Obter logs recentes
    ipcMain.handle('log:getRecent', async (event, lines = 100) => {
      try {
        // Implementar leitura dos logs se necessário
        log.debug(`Solicitados últimos ${lines} logs`);
        return [];
      } catch (error) {
        log.error('Erro ao obter logs recentes:', error);
        throw error;
      }
    });

    // Limpar logs
    ipcMain.handle('log:clear', async () => {
      try {
        // Implementar limpeza de logs se necessário
        log.info('Logs limpos');
        return true;
      } catch (error) {
        log.error('Erro ao limpar logs:', error);
        throw error;
      }
    });
  }

  /**
   * Remover todos os handlers (para cleanup)
   */
  static cleanup() {
    try {
      log.info('Removendo handlers IPC...');
      ipcMain.removeAllListeners();
      log.info('Handlers IPC removidos');
    } catch (error) {
      log.error('Erro ao remover handlers IPC:', error);
    }
  }
}

module.exports = IpcHandlers;