/**
 * BLE packet framing for the Even G2 glasses.
 *
 * The G2 image protocol works as follows:
 *   1. Split the BMP image data into packets of up to 194 bytes
 *   2. Prepend each packet with a 0x15 command byte and a syncID
 *   3. Send packets to both left and right displays via dual BLE
 *
 * Based on the Even Realities demo app protocol documentation.
 */

/** Maximum payload per BLE packet */
export const PACKET_PAYLOAD_SIZE = 194;

/** Command byte for image data transfer */
export const CMD_IMAGE = 0x15;

/** Header: command (1 byte) + syncID (1 byte) + sequence (2 bytes) */
export const HEADER_SIZE = 4;

export interface BlePacket {
  /** Raw bytes to send over BLE */
  data: Uint8Array;
  /** Packet sequence number (0-indexed) */
  sequence: number;
  /** Total number of packets in this frame */
  totalPackets: number;
}

let syncCounter = 0;

/**
 * Generate a new sync ID for a frame transfer.
 * Wraps around at 255.
 */
function nextSyncId(): number {
  syncCounter = (syncCounter + 1) & 0xff;
  return syncCounter;
}

/**
 * Split a BMP image into BLE packets ready for transmission.
 *
 * @param bmpData - Complete BMP file bytes
 * @returns Array of packets to send sequentially
 */
export function frameToBlePackets(bmpData: Uint8Array): BlePacket[] {
  const syncId = nextSyncId();
  const packets: BlePacket[] = [];
  const totalPackets = Math.ceil(bmpData.length / PACKET_PAYLOAD_SIZE);

  for (let i = 0; i < totalPackets; i++) {
    const offset = i * PACKET_PAYLOAD_SIZE;
    const chunkLen = Math.min(PACKET_PAYLOAD_SIZE, bmpData.length - offset);
    const chunk = bmpData.subarray(offset, offset + chunkLen);

    const packet = new Uint8Array(HEADER_SIZE + chunkLen);
    packet[0] = CMD_IMAGE;
    packet[1] = syncId;
    packet[2] = (i >> 8) & 0xff; // sequence high byte
    packet[3] = i & 0xff; // sequence low byte
    packet.set(chunk, HEADER_SIZE);

    packets.push({
      data: packet,
      sequence: i,
      totalPackets,
    });
  }

  return packets;
}

/**
 * Estimate the time to send one frame's worth of packets over BLE 5.2.
 *
 * BLE 5.2 with 2M PHY: ~190 bytes per connection interval (~7.5ms)
 * Practical throughput: ~25 KB/s per connection.
 *
 * @param bmpSizeBytes - Size of the BMP image in bytes
 * @returns Estimated transmission time in milliseconds
 */
export function estimateTransmitTimeMs(bmpSizeBytes: number): number {
  const throughputBytesPerSec = 25_000; // conservative BLE 5.2 estimate
  return (bmpSizeBytes / throughputBytesPerSec) * 1000;
}
