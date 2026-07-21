import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Marks a 🌐 route as bypassing JwtAuthGuard entirely (api-spec.md auth legend). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
