// Generated from the OpenAPI document of pronunciation-svc by scripts/gen-openapi-types.ts. Do not edit.

export interface paths {
    "/assess": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Score one recording of a practice sentence */
        post: operations["assess_assess_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/assess/custom": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Score one recording of a sentence the learner chose (Say it again)
         * @description Nothing is kept or reported: the recording and the sentence live for this request only.
         */
        post: operations["assess_custom_assess_custom_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/assess/endings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * The text heard in a recording, without the -ed and -s endings that were not said
         * @description Speech recognition repairs grammar; this gives the correction what was really said.
         */
        post: operations["assess_endings_assess_endings_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/assess/grammar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A message repaired by a small grammar model, once freely and once carefully
         * @description Nothing is kept or logged: the message lives for this request only.
         */
        post: operations["assess_grammar_assess_grammar_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/practice/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Sound groups, in display order */
        get: operations["list_categories_practice_categories_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/practice/sentences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Practice sentences, of one sound group or of every group */
        get: operations["list_sentences_practice_sentences_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/practice/pairs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Minimal pairs for "Hear and choose", of one group or of every group */
        get: operations["list_pairs_practice_pairs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/practice/sounds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The 45 sounds of the chart */
        get: operations["list_sounds_practice_sounds_get"];
        put?: never;
        post?: never;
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
        /**
         * AsSaidResult
         * @description The heard text as the learner said it: endings that were not said are taken off.
         */
        AsSaidResult: {
            /** Text */
            text: string;
        };
        /** AssessmentResult */
        AssessmentResult: {
            /** Sentenceid */
            sentenceId: string;
            /**
             * Quality
             * @enum {string}
             */
            quality: "ok" | "warning" | "unusable";
            /** Reasons */
            reasons: string[];
            /** Overall */
            overall: number | null;
            /** Accuracy */
            accuracy: number | null;
            /** Fluency */
            fluency: number | null;
            /** Prosody */
            prosody: number | null;
            /** Words */
            words: components["schemas"]["WordResult"][];
            /** Hints */
            hints: components["schemas"]["Hint"][];
            /** Misheard */
            misheard?: components["schemas"]["Misheard"][];
            pitch: components["schemas"]["Pitch"];
            /** Durationsec */
            durationSec: number;
            timingsMs: components["schemas"]["Timings"];
        };
        /** Body_assess_assess_post */
        Body_assess_assess_post: {
            /**
             * Audio
             * @description opus in webm/ogg, wav, mp4/aac or mp3
             */
            audio: string;
            /** Sentenceid */
            sentenceId: string;
        };
        /** Body_assess_custom_assess_custom_post */
        Body_assess_custom_assess_custom_post: {
            /**
             * Audio
             * @description opus in webm/ogg, wav, mp4/aac or mp3
             */
            audio: string;
            /**
             * Text
             * @description The sentence to say, 1 to 200 characters
             */
            text?: string | null;
        };
        /** Body_assess_endings_assess_endings_post */
        Body_assess_endings_assess_endings_post: {
            /**
             * Audio
             * @description opus in webm/ogg, wav, mp4/aac or mp3
             */
            audio: string;
            /**
             * Text
             * @description What speech recognition heard
             */
            text: string;
        };
        /** CategoriesOut */
        CategoriesOut: {
            /** Items */
            items: components["schemas"]["PracticeCategory"][];
        };
        /**
         * CustomAssessmentResult
         * @description A scoring of the learner's own sentence (Say it again): it also says whether the words
         *     heard are the sentence asked for, so a score is only shown for the right sentence.
         */
        CustomAssessmentResult: {
            /** Sentenceid */
            sentenceId: string;
            /**
             * Quality
             * @enum {string}
             */
            quality: "ok" | "warning" | "unusable";
            /** Reasons */
            reasons: string[];
            /** Overall */
            overall: number | null;
            /** Accuracy */
            accuracy: number | null;
            /** Fluency */
            fluency: number | null;
            /** Prosody */
            prosody: number | null;
            /** Words */
            words: components["schemas"]["WordResult"][];
            /** Hints */
            hints: components["schemas"]["Hint"][];
            /** Misheard */
            misheard?: components["schemas"]["Misheard"][];
            pitch: components["schemas"]["Pitch"];
            /** Durationsec */
            durationSec: number;
            timingsMs: components["schemas"]["Timings"];
            /** Matchessentence */
            matchesSentence: boolean;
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
        /** GrammarRequest */
        GrammarRequest: {
            /** Text */
            text: string;
        };
        /**
         * GrammarResult
         * @description The text repaired twice; both null when this installation has no grammar model.
         */
        GrammarResult: {
            /** Possible */
            possible?: string | null;
            /** Certain */
            certain?: string | null;
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /** Hint */
        Hint: {
            /** Group */
            group: string;
            /** Severity */
            severity: number;
            /** Wordindexes */
            wordIndexes: number[];
            /** Messagevi */
            messageVi: string;
            /** Titlevi */
            titleVi: string;
        };
        /** MinimalPair */
        MinimalPair: {
            /** Id */
            id: string;
            /** Category */
            category: string;
            a: components["schemas"]["PairWord"];
            b: components["schemas"]["PairWord"];
        };
        /**
         * Misheard
         * @description A word that, as it was said, a listener might take for another word.
         */
        Misheard: {
            /** Wordindex */
            wordIndex: number;
            /** Said */
            said: string;
            /** Saidvi */
            saidVi: string | null;
            /** Heardas */
            heardAs: string;
            /** Heardasvi */
            heardAsVi: string;
        };
        /** PairWord */
        PairWord: {
            /** Text */
            text: string;
            /** Ipa */
            ipa: string;
            /** Meaningvi */
            meaningVi: string;
        };
        /** PairsOut */
        PairsOut: {
            /** Items */
            items: components["schemas"]["MinimalPair"][];
        };
        /** PhoneResult */
        PhoneResult: {
            /** Expected */
            expected: string;
            /** Heard */
            heard: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "ok" | "wrong" | "missing" | "extra";
        };
        /** Pitch */
        Pitch: {
            /** Learner */
            learner: components["schemas"]["PitchPoint"][];
            /** Reference */
            reference: components["schemas"]["PitchPoint"][] | null;
        };
        /** PitchPoint */
        PitchPoint: {
            /** T */
            t: number;
            /** Hz */
            hz: number | null;
        };
        /** PracticeCategory */
        PracticeCategory: {
            /** Id */
            id: string;
            /** Namevi */
            nameVi: string;
            /** Descriptionvi */
            descriptionVi: string;
            /** Examplesound */
            exampleSound: string;
            /** Tipvi */
            tipVi: string;
            /** Mouthvi */
            mouthVi: string;
            /** Illustration */
            illustration: string;
            /** Order */
            order: number;
        };
        /** PracticeSentence */
        PracticeSentence: {
            /** Id */
            id: string;
            /** Category */
            category: string;
            /** Text */
            text: string;
            /** Words */
            words: components["schemas"]["PracticeWord"][];
            /** Focus */
            focus?: string[];
            /** Phones */
            phones?: string[];
        };
        /** PracticeWord */
        PracticeWord: {
            /** Text */
            text: string;
            /** Ipa */
            ipa: string;
            /** Focus */
            focus: boolean;
        };
        /** SentencesOut */
        SentencesOut: {
            /** Category */
            category: string | null;
            /** Items */
            items: components["schemas"]["PracticeSentence"][];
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
        /**
         * Sound
         * @description One tile of the sound chart: how to say the sound and how Vietnamese learners miss it.
         */
        Sound: {
            /** Id */
            id: string;
            /** Symbol */
            symbol: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "consonant" | "vowel" | "combined";
            /** Examples */
            examples: string[];
            /** Howvi */
            howVi: string;
            /** Vntrapvi */
            vnTrapVi: string;
            /** Groupid */
            groupId: string | null;
        };
        /** SoundsOut */
        SoundsOut: {
            /** Items */
            items: components["schemas"]["Sound"][];
        };
        /** Timings */
        Timings: {
            /** Decode */
            decode: number;
            /** Assess */
            assess: number;
            /** Reference */
            reference: number;
        };
        /** ValidationError */
        ValidationError: {
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
            /** Input */
            input?: unknown;
            /** Context */
            ctx?: Record<string, never>;
        };
        /** WordResult */
        WordResult: {
            /** Index */
            index: number;
            /** Text */
            text: string;
            /**
             * Rating
             * @enum {string}
             */
            rating: "good" | "understandable" | "wrong" | "missing";
            /** Score */
            score: number;
            /** Expected */
            expected: string;
            /** Heard */
            heard: string;
            /** Phones */
            phones: components["schemas"]["PhoneResult"][];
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
    assess_assess_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_assess_assess_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssessmentResult"];
                };
            };
            /** @description AUDIO_INVALID: empty, undecodable or too long recording */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED: the gateway sent no verified user */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SENTENCE_NOT_FOUND: unknown sentenceId */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description AUDIO_TOO_LARGE: the file is over 10 MB */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
            /** @description ASSESS_BUSY (header Retry-After) or UPSTREAM_UNAVAILABLE (the scoring engine is still loading) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_TIMEOUT: scoring took longer than the limit */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    assess_custom_assess_custom_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_assess_custom_assess_custom_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomAssessmentResult"];
                };
            };
            /** @description AUDIO_INVALID (recording) or TEXT_INVALID (the sentence to say) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED: the gateway sent no verified user */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description AUDIO_TOO_LARGE: the file is over 10 MB */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
            /** @description ASSESS_BUSY (header Retry-After) or UPSTREAM_UNAVAILABLE (the scoring engine is still loading) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_TIMEOUT: scoring took longer than the limit */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    assess_endings_assess_endings_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_assess_endings_assess_endings_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AsSaidResult"];
                };
            };
            /** @description AUDIO_INVALID (recording) or TEXT_INVALID (the sentence to say) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UNAUTHENTICATED: the gateway sent no verified user */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description AUDIO_TOO_LARGE: the file is over 10 MB */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
            /** @description ASSESS_BUSY (header Retry-After) or UPSTREAM_UNAVAILABLE (the scoring engine is still loading) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description UPSTREAM_TIMEOUT: scoring took longer than the limit */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    assess_grammar_assess_grammar_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GrammarRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GrammarResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
            /** @description UPSTREAM_UNAVAILABLE: the models are still loading */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    list_categories_practice_categories_get: {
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
                    "application/json": components["schemas"]["CategoriesOut"];
                };
            };
        };
    };
    list_sentences_practice_sentences_get: {
        parameters: {
            query?: {
                category?: string | null;
            };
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
                    "application/json": components["schemas"]["SentencesOut"];
                };
            };
            /** @description CATEGORY_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_pairs_practice_pairs_get: {
        parameters: {
            query?: {
                category?: string | null;
            };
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
                    "application/json": components["schemas"]["PairsOut"];
                };
            };
            /** @description CATEGORY_NOT_FOUND */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_sounds_practice_sounds_get: {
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
                    "application/json": components["schemas"]["SoundsOut"];
                };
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
