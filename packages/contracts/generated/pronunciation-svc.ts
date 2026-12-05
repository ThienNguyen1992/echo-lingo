// Generated from the OpenAPI document of pronunciation-svc by scripts/gen-openapi-types.ts. Do not edit.

export interface paths {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health */
        get: operations["health_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** DependencyCheck */
        DependencyCheck: {
            /**
             * Name
             * @enum {string}
             */
            name: "postgres" | "redis" | "rabbitmq" | "minio" | "models";
            /**
             * Status
             * @enum {string}
             */
            status: "up" | "down";
            /** Latencyms */
            latencyMs?: number | null;
            /** Error */
            error?: string | null;
        };
        /** ServiceHealth */
        ServiceHealth: {
            /**
             * Service
             * @enum {string}
             */
            service: "web" | "api-gateway" | "user-svc" | "conversation-svc" | "media-svc" | "speech-svc" | "pronunciation-svc";
            /**
             * Status
             * @enum {string}
             */
            status: "up" | "starting" | "down";
            /** Version */
            version: string;
            /** Uptimesec */
            uptimeSec: number;
            /** Checks */
            checks: components["schemas"]["DependencyCheck"][];
            /** Timestamp */
            timestamp: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    health_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ServiceHealth"];
                };
            };
        };
    };
}
