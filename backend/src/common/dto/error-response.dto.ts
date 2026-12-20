import { ApiProperty } from '@nestjs/swagger';

/**
 * Standard error response body (issue #1209).
 *
 * Every error emitted by the GlobalExceptionFilter has this shape.
 * Declaring it as a Swagger DTO means the OpenAPI document and all
 * generated clients get a consistent, typed error contract instead of
 * treating error bodies as opaque objects.
 */
export class ErrorResponseDto {
  @ApiProperty({
    description: 'HTTP status code.',
    example: 400,
  })
  statusCode: number;

  @ApiProperty({
    description: 'ISO-8601 timestamp when the error occurred.',
    example: '2024-01-15T10:30:00.000Z',
  })
  timestamp: string;

  @ApiProperty({
    description: 'Request path that produced the error.',
    example: '/api/v1/puzzles/active',
  })
  path: string;

  @ApiProperty({
    description: 'Human-readable error message or validation error array.',
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Puzzle not found',
  })
  message: string | string[];

  @ApiProperty({
    description:
      'Unique trace ID for correlating the error with server logs (matches the X-Trace-Id response header).',
    example: '3b9a4f2c-1234-4abc-9def-0123456789ab',
  })
  traceId: string;
}
