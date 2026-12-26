import { Queue, Worker, Job } from "bullmq";
import { Redis } from "ioredis";
import { createRedisConnection } from "../config/redis.js";
import {
  processRiderMatchingRound,
  RiderMatchingJobData,
} from "../modules/rider/riderMatching.service.js";
import { OrderReadyPayload } from "../modules/order/order.service.js";

export const RIDER_MATCHING_QUEUE = "rider-matching";

let matchingQueue: Queue<RiderMatchingJobData> | null = null;
let matchingWorker: Worker<RiderMatchingJobData> | null = null;
let queueConnection: Redis | null = null;
let workerConnection: Redis | null = null;

export const getRiderMatchingQueue = (): Queue<RiderMatchingJobData> => {
  if (!matchingQueue) {
    queueConnection = createRedisConnection();
    queueConnection.on("error", (err) => {
      console.error("[Redis Queue] connection error:", err.message);
    });

    matchingQueue = new Queue<RiderMatchingJobData>(RIDER_MATCHING_QUEUE, {
      connection: queueConnection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    });

    matchingQueue.on("error", (err) => {
      console.error("[BullMQ Queue] rider-matching error:", err.message);
    });
  }

  return matchingQueue;
};

const enqueueRoundJob = async (
  data: RiderMatchingJobData,
  delayMs: number,
  jobId: string
): Promise<void> => {
  const queue = getRiderMatchingQueue();
  await queue.add("match-round", data, {
    jobId,
    delay: delayMs,
  });
};

export const enqueueRiderMatching = async (
  payload: OrderReadyPayload
): Promise<void> => {
  await enqueueRoundJob(
    {
      orderId: payload.orderId,
      restaurantId: payload.restaurantId,
      location: payload.location,
      round: 0,
    },
    0,
    `match-${payload.orderId}-0`
  );
};

export const enqueueNextMatchingRound = async (
  data: RiderMatchingJobData,
  rejectedRiderId: string
): Promise<void> => {
  await enqueueRoundJob(
    data,
    0,
    `match-${data.orderId}-${data.round}-after-${rejectedRiderId}`
  );
};

export const startRiderMatchingWorker = (): Worker<RiderMatchingJobData> => {
  if (matchingWorker) {
    return matchingWorker;
  }

  workerConnection = createRedisConnection();
  workerConnection.on("error", (err) => {
    console.error("[Redis Worker] connection error:", err.message);
  });

  matchingWorker = new Worker<RiderMatchingJobData>(
    RIDER_MATCHING_QUEUE,
    async (job: Job<RiderMatchingJobData>) => {
      return processRiderMatchingRound(job.data, enqueueRoundJob);
    },
    {
      connection: workerConnection,
      concurrency: 10,
    }
  );

  matchingWorker.on("failed", (job, err) => {
    console.error(
      `[BullMQ Worker] Job ${job?.id} failed for order ${job?.data?.orderId}:`,
      err.message
    );
  });

  matchingWorker.on("error", (err) => {
    console.error("[BullMQ Worker] rider-matching error:", err.message);
  });

  console.log("BullMQ rider-matching worker started");
  return matchingWorker;
};

export const closeRiderMatching = async (): Promise<void> => {
  if (matchingWorker) {
    await matchingWorker.close();
    matchingWorker = null;
  }
  if (workerConnection) {
    await workerConnection.quit().catch(() => workerConnection?.disconnect());
    workerConnection = null;
  }
  if (matchingQueue) {
    await matchingQueue.close();
    matchingQueue = null;
  }
  if (queueConnection) {
    await queueConnection.quit().catch(() => queueConnection?.disconnect());
    queueConnection = null;
  }
};
