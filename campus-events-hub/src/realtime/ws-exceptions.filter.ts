import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseWsExceptionFilter, WsException } from '@nestjs/websockets';

/**
 * The HTTP exception filter does not run for sockets. This one turns the HttpExceptions thrown by
 * services and pipes into a clean `exception` event: { status: 'error', message }.
 */
@Catch()
export class WsExceptionsFilter extends BaseWsExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof HttpException) {
      const message = [400, 422].includes(exception.getStatus())
        ? 'Invalid payload'
        : exception.message;
      super.catch(new WsException(message), host);
      return;
    }
    super.catch(exception, host); // unknown errors => generic "Internal server error"
  }
}
