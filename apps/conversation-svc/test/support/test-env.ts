/** Valid conversation-svc settings whose servers do not exist: nothing listens on port 9. */
export const TEST_ENV = {
  CONVERSATION_DB_URL: 'postgresql://conversation_svc:pw@127.0.0.1:9/conversation_db',
  RABBITMQ_URL: 'amqp://echo:pw@127.0.0.1:9',
  MINIO_ENDPOINT: 'http://127.0.0.1:9',
  MINIO_ACCESS_KEY: 'conversation-svc',
  MINIO_SECRET_KEY: 'secret-for-tests',
  USER_SVC_URL: 'http://127.0.0.1:9',
  SPEECH_SVC_URL: 'http://127.0.0.1:9',
  PRONUNCIATION_SVC_URL: 'http://127.0.0.1:9',
  MEDIA_SVC_URL: 'http://127.0.0.1:9',
  LLM_PROVIDER: 'fake',
  TOPIC_DRAFT_SECRET: 'topic-draft-secret-for-tests-only-0123456789',
};
