import { ApiProperty } from '@nestjs/swagger';
import { Type } from '@nestjs/common';

export class OffsetPaginationMetaDto {
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
  @ApiProperty() totalPages: number;

  constructor(page: number, limit: number, total: number) {
    this.page = page;
    this.limit = limit;
    this.total = total;
    this.totalPages = Math.ceil(total / limit);
  }
}

export class CursorPaginationMetaDto {
  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;

  constructor(nextCursor: string | null) {
    this.nextCursor = nextCursor;
  }
}

/**
 * Response envelope for `[offset]` list endpoints: `{ data, meta }`.
 * Swagger can't express generics natively, so each call site builds its own
 * decorated response class via this factory — see api-spec.md's conventions.
 */
export function OffsetPaginatedResponseDto<T>(itemType: Type<T>) {
  class OffsetPaginatedResponse {
    @ApiProperty({ type: [itemType] })
    data: T[];

    @ApiProperty({ type: OffsetPaginationMetaDto })
    meta: OffsetPaginationMetaDto;

    constructor(data: T[], meta: OffsetPaginationMetaDto) {
      this.data = data;
      this.meta = meta;
    }
  }
  return OffsetPaginatedResponse;
}

/** Response envelope for `[cursor]` list endpoints: `{ data, meta: { nextCursor } }`. */
export function CursorPaginatedResponseDto<T>(itemType: Type<T>) {
  class CursorPaginatedResponse {
    @ApiProperty({ type: [itemType] })
    data: T[];

    @ApiProperty({ type: CursorPaginationMetaDto })
    meta: CursorPaginationMetaDto;

    constructor(data: T[], meta: CursorPaginationMetaDto) {
      this.data = data;
      this.meta = meta;
    }
  }
  return CursorPaginatedResponse;
}
