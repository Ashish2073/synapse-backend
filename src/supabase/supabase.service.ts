import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { AppConfigService } from '../config/app-config.service.js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private readonly logger = new Logger(SupabaseService.name);
  readonly client: SupabaseClient;

  constructor(private readonly config: AppConfigService) {
    this.client = createClient(config.get('SUPABASE_URL'), config.get('SUPABASE_PUBLISHABLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async onModuleInit(): Promise<void> {
    const url = this.config.get('SUPABASE_URL');
    const key = this.config.get('SUPABASE_PUBLISHABLE_KEY');
    const res = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      throw new Error(`Supabase connection failed (${res.status})`);
    }
    this.logger.log(`Connected to Supabase (${new URL(url).host})`);
  }
}
