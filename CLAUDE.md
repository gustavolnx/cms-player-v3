# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Essential Commands

### Development
```bash
# Start in development mode (with debug logging)
npm run dev

# Start in production mode
npm start

# Run tests with coverage
npm test

# Watch mode for continuous testing
npm run test:watch
```

### Building and Distribution
```bash
# Build for all platforms
npm run build

# Platform-specific builds
npm run build:win     # Windows (both x64 and ia32)
npm run build:mac     # macOS (x64 and arm64)
npm run build:linux   # Linux AppImage

# Clean build artifacts
npm run clean
```

### Development Tools
```bash
# Rebuild native dependencies after Electron version change
npm run rebuild

# Package without creating installer (for testing)
npm pack
```

## Core Architecture

### Main Process Structure
The application follows Electron's multi-process architecture with a clear separation of concerns:

- **Main Process** (`src/main/`): Handles window management, system integration, and IPC coordination
- **Renderer Process** (`src/renderer/`): Manages the media display interface and user interactions
- **Core Business Logic** (`src/core/`): Platform-agnostic media processing and scheduling

### Key Components Integration

**PlayerCore** (`src/core/player.js`) serves as the central orchestrator that coordinates:
- **AuthManager**: JWT-based authentication with CMS server
- **SyncManager**: Playlist synchronization using content hashes for efficient updates
- **SchedulerManager**: Advanced recurring and simple scheduling with timezone support
- **PlaylistManager**: Media playback control with automatic progression
- **HeartbeatManager**: Connection monitoring and automatic reconnection

### Media Management Architecture

**MediaManager** (`src/core/media/manager.js`) provides unified interface for:
- **ImageMediaHandler**: Optimized image display with memory management
- **VideoMediaHandler**: Hardware-accelerated video playback
- **HtmlMediaHandler**: Sandboxed HTML content rendering
- **NewsMediaHandler**: RSS feed processing with AI filtering integration

### Scheduling System

The scheduler supports both simple date/time-based and complex recurring schedules:
- **Recurring Types**: daily, weekly, monthly, custom patterns
- **Time Range Validation**: Precise minute-level scheduling with timezone awareness  
- **Real-time Activation**: Automatic content switching based on schedule changes
- **Priority Handling**: Scheduled content overrides default playlist items

### Configuration Management

**Config** (`src/core/config.js`) uses electron-store for persistent settings:
- **Player Identity**: Unique player ID and authentication credentials
- **CMS Integration**: Server URLs, sync intervals, retry policies
- **Performance Settings**: Cache limits, memory thresholds, preload strategies
- **Logging Configuration**: Log levels, rotation settings, remote telemetry

## Development Patterns

### Error Handling and Recovery
All core modules implement robust error handling with:
- Automatic retry mechanisms for network operations
- Graceful degradation when external services are unavailable
- Memory cleanup on failures to prevent resource leaks
- Structured logging for debugging and monitoring

### Memory Management
Critical for 24/7 operation:
- Explicit cleanup methods in all managers (`cleanup()`)
- Event listener removal to prevent memory leaks
- Media resource disposal after playback
- Cache size limits with LRU eviction

### Event-Driven Architecture
Inter-component communication uses custom event system:
- Managers emit status changes and errors
- PlayerCore coordinates responses to events
- IPC bridge forwards events to renderer process
- External CMS notifications trigger sync operations

## Testing Strategy

Tests should be organized as:
- **Unit Tests**: Individual component functionality
- **Integration Tests**: Manager interactions and data flow
- **End-to-End Tests**: Complete player workflows using Playwright

### Test Configuration
Jest is configured with:
- Node.js environment for main process testing
- Setup file for common test utilities (`tests/setup.js`)
- Coverage reporting with HTML output
- 30-second timeout for integration tests

## CMS Integration Points

### Authentication Flow
1. Player authenticates with CMS using stored credentials
2. Receives JWT token valid for 24 hours
3. Token used for all subsequent API calls
4. Automatic token refresh before expiration

### Content Synchronization
1. Regular polling for playlist updates using content hash comparison
2. Download only changed media files to minimize bandwidth
3. Atomic playlist updates to prevent partial state
4. WebSocket connection for real-time change notifications

### Telemetry and Monitoring
Player reports to CMS:
- Playback statistics and media performance metrics
- System health data (CPU, memory, disk usage)
- Error reports with stack traces for debugging
- Schedule execution logs for compliance tracking

## Build System Notes

### Electron Builder Configuration
- **Windows**: NSIS installer with admin elevation support
- **macOS**: DMG with both Intel and Apple Silicon support
- **Linux**: AppImage for maximum compatibility
- **Code Signing**: Disabled for development, should be enabled for production releases

### Dependencies Management
- **Production Dependencies**: Minimal runtime requirements only
- **DevDependencies**: Build tools and testing frameworks
- **Native Modules**: Automatic rebuilding for target Electron version
- **Node Version**: Requires Node.js 18+ for modern JavaScript features

## Performance Considerations

### Resource Optimization
- Preload media based on schedule predictions
- Limit concurrent downloads to prevent bandwidth saturation
- Use hardware acceleration for video decoding when available
- Implement efficient cache eviction to stay within memory limits

### Reliability Features  
- Automatic recovery from network disconnections
- Fallback to cached content when CMS is unreachable
- Health checks with automatic restart on critical failures
- Comprehensive logging for production troubleshooting