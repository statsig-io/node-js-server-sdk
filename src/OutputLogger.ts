/* eslint-disable @typescript-eslint/no-explicit-any */
import { LoggerInterface } from './StatsigOptions';
import { redactText } from './utils/redactSecrets';

let _logger: LoggerInterface = { ...console, logLevel: 'warn' };
let _sdkKey: string | null = null;

export default abstract class OutputLogger {
  static getLogger(): LoggerInterface {
    return _logger;
  }

  static debug(message?: any, ...optionalParams: any[]) {
    if (_logger.logLevel === 'debug') {
      const sanitizedMessage = this.sanitizeError(message);
      _logger.debug && _logger.debug(sanitizedMessage, ...optionalParams);
    }
  }

  static info(message?: any, ...optionalParams: any[]) {
    if (_logger.logLevel === 'debug' || _logger.logLevel === 'info') {
      const sanitizedMessage = this.sanitizeError(message);
      _logger.info && _logger.info(sanitizedMessage, ...optionalParams);
    }
  }

  static warn(message?: any, ...optionalParams: any[]) {
    if (
      _logger.logLevel === 'debug' ||
      _logger.logLevel === 'info' ||
      _logger.logLevel === 'warn'
    ) {
      const sanitizedMessage = this.sanitizeError(message);
      _logger.warn(sanitizedMessage, ...optionalParams);
    }
  }

  static error(message?: any, ...optionalParams: any[]) {
    if (
      _logger.logLevel === 'debug' ||
      _logger.logLevel === 'info' ||
      _logger.logLevel === 'warn' ||
      _logger.logLevel === 'error'
    ) {
      const sanitizedMessage = this.sanitizeError(message);
      _logger.error(sanitizedMessage, ...optionalParams);
    }
  }

  static setLogger(logger: LoggerInterface, sdkKey: string) {
    _logger = logger;
    _sdkKey = sdkKey;
  }

  static resetLogger() {
    _logger = { ...console, logLevel: 'warn' };
  }

  static sanitizeError(message: any): any {
    try {
      if (message instanceof Error) {
        if (_sdkKey === null) return message;
        const text = message.toString();
        return typeof text === 'string'
          ? redactText(text, _sdkKey)
          : '[REDACTED]';
      }
      return typeof message === 'string'
        ? redactText(message, _sdkKey)
        : message;
    } catch {
      // Even checking instanceof can throw for an unreadable adapter error.
      return '[REDACTED]';
    }
  }
}
