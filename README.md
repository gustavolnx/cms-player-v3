# CMS Player V3 🎯

Player Electron de terceira geração para reprodução de mídia digital, completamente reescrito do zero com foco em performance, estabilidade e zero vazamentos de memória.

## ✨ Características Principais

- **🔄 Zero Vazamentos de Memória**: Gestão rigorosa de recursos com cleanup automático
- **⚡ Alta Performance**: Otimizações em todos os níveis para reprodução 24/7
- **🎯 Estabilidade**: Arquitetura robusta com recovery automático
- **📱 Multi-mídia**: Suporte completo a imagens, vídeos, HTML e RSS
- **⏰ Agendamento Avançado**: Suporte a agendamento simples e recorrente
- **💾 Cache Inteligente**: Preload baseado em schedule com limpeza automática
- **🔧 Auto-atualização**: Sistema de atualização em background

## 🏗️ Arquitetura

```
cms-player-v3/
├── src/
│   ├── main/              # Processo principal do Electron
│   ├── renderer/          # Interface de usuário
│   ├── core/              # Lógica de negócio
│   │   ├── media/         # Gerenciadores de mídia
│   │   ├── cache/         # Sistema de cache
│   │   └── memory/        # Gestão de memória
│   └── utils/             # Utilitários
```

## 🚀 Instalação

```bash
# Instalar dependências
npm install

# Modo desenvolvimento
npm run dev

# Iniciar em produção
npm start

# Construir para distribuição
npm run build
```

## 📋 Comandos Disponíveis

- `npm start` - Iniciar player em modo produção
- `npm run dev` - Iniciar em modo desenvolvimento
- `npm test` - Executar testes
- `npm run build` - Construir para todas as plataformas
- `npm run build:win` - Construir apenas para Windows
- `npm run build:mac` - Construir apenas para macOS
- `npm run build:linux` - Construir apenas para Linux

## ⚙️ Configuração

O player utiliza configuração automática através de arquivo JSON local com as seguintes opções:

- **CMS URL**: URL do servidor CMS
- **Player ID**: Identificador único do player
- **Configurações de Cache**: Limites e políticas de cache
- **Agendamento**: Configurações de horário e fuso

## 🔗 Integração com CMS

O player se conecta automaticamente com o CMS através de:

1. **Autenticação JWT**: Sistema seguro de tokens
2. **Sincronização**: Download de playlists baseado em hash
3. **Heartbeat**: Ping periódico para manter conexão
4. **Atualizações**: Recebe notificações de mudanças em tempo real

## 📊 Monitoramento

- **Métricas de Performance**: Uso de CPU, memória e disco
- **Logs Estruturados**: Sistema de logs com rotação automática
- **Telemetria**: Envio de estatísticas para o CMS
- **Health Checks**: Verificações periódicas de saúde do sistema

## 🛠️ Tecnologias

- **Electron 25+**: Framework principal
- **Node.js 18+**: Runtime JavaScript
- **axios**: Cliente HTTP com retry
- **electron-store**: Armazenamento local
- **electron-log**: Sistema de logs
- **Jest**: Framework de testes

## 🔧 Desenvolvimento

### Estrutura de Testes

```bash
tests/
├── unit/           # Testes unitários
├── integration/    # Testes de integração
└── e2e/           # Testes end-to-end
```

### Executar Testes

```bash
npm test                 # Todos os testes
npm run test:watch      # Modo watch
npm run test:coverage   # Com cobertura
```

## 📖 Documentação Técnica

- [Arquitetura](docs/architecture.md)
- [API](docs/api.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Contribuição](docs/contributing.md)

## 🐛 Solução de Problemas

### Problemas Comuns

1. **Player não conecta**: Verificar URL do CMS e conectividade
2. **Mídia não carrega**: Verificar permissões de arquivo
3. **Performance baixa**: Verificar uso de memória e cache

### Logs

Logs são salvos automaticamente em:
- Windows: `%APPDATA%/cms-player-v3/logs/`
- macOS: `~/Library/Logs/cms-player-v3/`
- Linux: `~/.config/cms-player-v3/logs/`

## 🤝 Contribuição

1. Fork o projeto
2. Crie uma branch para sua feature
3. Faça commit das mudanças
4. Push para a branch
5. Abra um Pull Request

## 📄 Licença

Este projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.

## 🔄 Changelog

### v3.0.0
- Reescrita completa do player
- Arquitetura otimizada para performance
- Sistema de cache inteligente
- Gestão avançada de memória
- Suporte completo a agendamento recorrente