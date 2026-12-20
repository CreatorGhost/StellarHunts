import {
  type ExceptionFilter,
  Catch,
  type ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  TRACE_ID_HEADER,
  TRACE_ID_PROPERTY,
} from '../interceptors/request-trace.interceptor';

type TracedRequest = Request & { [TRACE_ID_PROPERTY]?: string };

function resolveTraceId(request: TracedRequest, response: Response): string {
  const reqTraceId = request[TRACE_ID_PROPERTY];
  if (typeof reqTraceId === 'string' && reqTraceId.length > 0) {
    return reqTraceId;
  }

  const headerValue = request.headers?.[TRACE_ID_HEADER.toLowerCase()];
  if (typeof headerValue === 'string' && headerValue.length > 0) {
    return headerValue;
  }
  if (Array.isArray(headerValue)) {
    const first = headerValue.find(
      (value): value is string => typeof value === 'string' && value.length > 0,
    );
    if (first) {
      return first;
    }
  }

  const resHeader = response.getHeader?.(TRACE_ID_HEADER);
  if (typeof resHeader === 'string' && resHeader.length > 0) {
    return resHeader;
  }

  return uuidv4();
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<TracedRequest>();
    const traceId = resolveTraceId(request, response);

    if (
      !response.headersSent &&
      typeof response.setHeader === 'function' &&
      !response.getHeader?.(TRACE_ID_HEADER)
    ) {
      response.setHeader(TRACE_ID_HEADER, traceId);
    }

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: any = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = exception.getResponse();
    } else if (exception instanceof Error) {
      // Log the full error for debugging
      this.logger.error(
        `[${traceId}] Unhandled error: ${exception.message}`,
        exception.stack,
      );
      message =
        process.env.NODE_ENV === 'production'
          ? 'Internal server error'
          : exception.message;
    }

    // Log the error details
    this.logger.error(
      `[${traceId}] HTTP ${status} Error: ${JSON.stringify(message)} - ${request.method} ${request.url}`,
    );

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message,
      traceId,
    });
  }
}
