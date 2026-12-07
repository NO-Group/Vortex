import { HttpClient } from './http.js';
import type {
  VCaptchaChallenge,
  VCaptchaConfig,
  VCaptchaSolution,
  VCaptchaStats,
  VCaptchaVerifyResult,
} from './types.js';

/**
 * VCaptcha — temporal-spatial sequence recall captcha.
 *
 * The user watches cells light up in sequence on a grid, then reproduces
 * the sequence by clicking. This tests cognition (working memory + spatial
 * recall), not perception — immune to OCR, vision AI, and behavioral
 * profiling.
 *
 * ```ts
 * const challenge = await vortex.vcaptcha.challenge();
 * // flash cells per challenge.mode / gridSize / sequenceLength
 * const result = await vortex.vcaptcha.verify({ challengeId: challenge.challengeId, clicks });
 * ```
 */
export class VCaptcha {
  constructor(private readonly http: HttpClient) {}

  /**
   * Generate a new VCaptcha challenge.
   *
   * Returns the grid dimensions and metadata. The correct sequence
   * is stored server-side and never exposed to the client.
   */
  async challenge(opts?: {
    mode?: 'sequence' | 'negative' | 'pattern';
    gridSize?: number;
    sequenceLength?: number;
  }): Promise<VCaptchaChallenge> {
    return this.http.request<VCaptchaChallenge>('/v1/vcaptcha/challenge', {
      method: 'POST',
      body: opts ?? {},
    });
  }

  /**
   * Verify a VCaptcha solution.
   *
   * Sends the challenge ID (HMAC hash) and the sequence of cell
   * indices the user clicked. Returns valid=true on success, or a
   * new challenge on failure.
   */
  async verify(solution: VCaptchaSolution): Promise<VCaptchaVerifyResult> {
    return this.http.request<VCaptchaVerifyResult>('/v1/vcaptcha/verify', {
      method: 'POST',
      body: solution,
    });
  }

  /** Get current VCaptcha configuration. */
  async getConfig(): Promise<VCaptchaConfig> {
    const resp = await this.http.request<{ config: VCaptchaConfig }>('/v1/vcaptcha/config');
    return resp.config;
  }

  /** Update VCaptcha configuration (admin only). */
  async updateConfig(
    patch: Partial<Omit<VCaptchaConfig, 'id' | 'updated_at'>>,
  ): Promise<VCaptchaConfig> {
    const resp = await this.http.request<{ config: VCaptchaConfig }>('/v1/vcaptcha/config', {
      method: 'PATCH',
      body: patch,
    });
    return resp.config;
  }

  /** Get challenge statistics (admin only). */
  async getStats(): Promise<VCaptchaStats> {
    const resp = await this.http.request<{ stats: VCaptchaStats }>('/v1/vcaptcha/stats');
    return resp.stats;
  }

  /** Delete expired challenges (admin only). */
  async cleanup(): Promise<{ deleted: number }> {
    return this.http.request<{ deleted: number }>('/v1/vcaptcha/cleanup', {
      method: 'POST',
    });
  }
}
