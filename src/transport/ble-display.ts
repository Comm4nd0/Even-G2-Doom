/**
 * BLE display transport for Even G2 glasses.
 *
 * Manages sending frame data to the glasses via the Even Hub SDK's
 * BLE bridge. Handles packet sequencing, frame rate throttling,
 * and dual-lens synchronization.
 *
 * Architecture:
 *   [Frame converter] → BMP bytes
 *     → [packet.ts] → BLE packets
 *       → [this module] → Even Hub SDK → iPhone BLE → G2 glasses
 */

import { frameToBlePackets, estimateTransmitTimeMs } from "./packet.js";

export interface DisplayStats {
  /** Frames successfully sent */
  framesSent: number;
  /** Frames dropped due to BLE backpressure */
  framesDropped: number;
  /** Current effective FPS */
  fps: number;
  /** Average transmit time per frame in ms */
  avgTransmitMs: number;
}

export class BleDisplay {
  private sdk: any;
  private sending = false;
  private stats: DisplayStats = {
    framesSent: 0,
    framesDropped: 0,
    fps: 0,
    avgTransmitMs: 0,
  };
  private fpsTimestamp = 0;
  private fpsCounter = 0;
  private transmitTimes: number[] = [];

  constructor(evenSdk: any) {
    this.sdk = evenSdk;
  }

  /**
   * Send a 1-bit BMP frame to both lenses of the G2 glasses.
   *
   * If a previous frame is still being transmitted, the new frame
   * is dropped (frame skipping) to avoid BLE congestion.
   */
  async sendFrame(bmpData: Uint8Array): Promise<boolean> {
    if (this.sending) {
      this.stats.framesDropped++;
      return false;
    }

    this.sending = true;
    const startTime = performance.now();

    try {
      const packets = frameToBlePackets(bmpData);

      // Send to both left and right displays simultaneously.
      // The Even G2 has independent BLE connections for each lens.
      await Promise.all([
        this.sendToLens("left", packets),
        this.sendToLens("right", packets),
      ]);

      this.stats.framesSent++;
      this.trackFps();
      this.trackTransmitTime(performance.now() - startTime);
      return true;
    } catch (err) {
      console.error("[BleDisplay] Frame send failed:", err);
      this.stats.framesDropped++;
      return false;
    } finally {
      this.sending = false;
    }
  }

  /**
   * Send a BMP frame using the Even Hub SDK's high-level image API.
   * This is the preferred method when the SDK supports it.
   */
  async sendFrameViaSdk(bmpData: Uint8Array): Promise<boolean> {
    if (this.sending) {
      this.stats.framesDropped++;
      return false;
    }

    this.sending = true;
    const startTime = performance.now();

    try {
      if (this.sdk?.display?.sendImage) {
        await this.sdk.display.sendImage(bmpData, {
          format: "bmp",
          target: "both",
        });
      } else if (this.sdk?.sendImage) {
        await this.sdk.sendImage(bmpData);
      } else {
        // Fallback: use raw BLE packet approach
        const packets = frameToBlePackets(bmpData);
        await Promise.all([
          this.sendToLens("left", packets),
          this.sendToLens("right", packets),
        ]);
      }

      this.stats.framesSent++;
      this.trackFps();
      this.trackTransmitTime(performance.now() - startTime);
      return true;
    } catch (err) {
      console.error("[BleDisplay] SDK send failed:", err);
      this.stats.framesDropped++;
      return false;
    } finally {
      this.sending = false;
    }
  }

  getStats(): DisplayStats {
    return { ...this.stats };
  }

  /**
   * Get the estimated max FPS based on BLE throughput.
   */
  getEstimatedMaxFps(bmpSizeBytes: number): number {
    const txTime = estimateTransmitTimeMs(bmpSizeBytes);
    return Math.floor(1000 / txTime);
  }

  private async sendToLens(
    lens: "left" | "right",
    packets: { data: Uint8Array }[]
  ): Promise<void> {
    if (!this.sdk?.ble?.write) return;

    for (const packet of packets) {
      await this.sdk.ble.write(lens, packet.data);
    }
  }

  private trackFps(): void {
    const now = performance.now();
    this.fpsCounter++;

    if (now - this.fpsTimestamp >= 1000) {
      this.stats.fps = this.fpsCounter;
      this.fpsCounter = 0;
      this.fpsTimestamp = now;
    }
  }

  private trackTransmitTime(ms: number): void {
    this.transmitTimes.push(ms);
    if (this.transmitTimes.length > 30) this.transmitTimes.shift();
    this.stats.avgTransmitMs =
      this.transmitTimes.reduce((a, b) => a + b, 0) /
      this.transmitTimes.length;
  }
}
