// Generated from the OpenAPI document of speech-svc by scripts/gen-openapi-types.ts. Do not edit.

export interface paths {
    "/stt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Speech to text */
        post: operations["speech_to_text_stt_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/tts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Text to speech */
        post: operations["text_to_speech_tts_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/voices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Available voices */
        get: operations["list_voices_voices_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/embeddings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Texts to vectors */
        post: operations["text_to_vectors_embeddings_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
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
        /** Body_speech_to_text_stt_post */
        Body_speech_to_text_stt_post: {
            /**
             * Audio
             * @description opus in webm/ogg, wav, mp4/aac or mp3
             */
            audio: string;
        };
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
        /** EmbeddingsIn */
        EmbeddingsIn: {
            /** Texts */
            texts: string[];
        };
        /** EmbeddingsOut */
        EmbeddingsOut: {
            /** Vectors */
            vectors: number[][];
            /** Dimensions */
            dimensions: number;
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
        /** SttOut */
        SttOut: {
            /** Text */
            text: string;
            /** Words */
            words: components["schemas"]["WordOut"][];
            /** Confidence */
            confidence: number;
            /** Durationsec */
            durationSec: number;
        };
        /** TtsIn */
        TtsIn: {
            /** Text */
            text: string;
            /**
             * Voice
             * @enum {string}
             */
            voice: "af_heart" | "am_michael" | "bf_emma" | "bm_george";
            /**
             * Speed
             * @enum {string}
             */
            speed: "slow" | "normal";
        };
        /** VoiceOut */
        VoiceOut: {
            /** Id */
            id: string;
            /** Name */
            name: string;
            /**
             * Gender
             * @enum {string}
             */
            gender: "female" | "male";
            /**
             * Accent
             * @enum {string}
             */
            accent: "american" | "british";
        };
        /** WordOut */
        WordOut: {
            /** Word */
            word: string;
            /** Start */
            start: number;
            /** End */
            end: number;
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
    speech_to_text_stt_post: {
        parameters: {
            query?: {
                language?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_speech_to_text_stt_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SttOut"];
                };
            };
            /** @description AUDIO_TOO_LARGE: the file is over 10 MB */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description AUDIO_INVALID: not decodable, empty or longer than 60 s */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_UNAVAILABLE: the model is still loading */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_TIMEOUT: recognition took longer than the limit */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    text_to_speech_tts_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TtsIn"];
            };
        };
        responses: {
            /** @description Opus in Ogg; X-Audio-Duration-Ms and X-Cache (hit | miss) headers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "audio/ogg": string;
                };
            };
            /** @description VALIDATION_FAILED: unknown voice or speed, empty or too long text */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_UNAVAILABLE: the model is still loading */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_TIMEOUT: synthesis took longer than the limit */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    list_voices_voices_get: {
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
                    "application/json": components["schemas"]["VoiceOut"][];
                };
            };
        };
    };
    text_to_vectors_embeddings_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EmbeddingsIn"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmbeddingsOut"];
                };
            };
            /** @description VALIDATION_FAILED: no text, more than 32, or one empty or too long */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_UNAVAILABLE: loading, or the text model could not be loaded */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_TIMEOUT: it took longer than the limit */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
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
