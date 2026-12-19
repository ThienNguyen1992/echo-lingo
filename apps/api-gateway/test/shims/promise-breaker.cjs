// Jest-only stand-in for promise-breaker (ESM-only; Jest runs CommonJS). amqp-connection-manager
// uses just `addCallback(done, promiseOrFn)`: return the promise and also call `done` if given.
// Production uses the real package (Node 24 loads ESM from CommonJS natively).
exports.addCallback = function addCallback(done, promiseOrFn) {
  const promise =
    typeof promiseOrFn === 'function'
      ? Promise.resolve().then(promiseOrFn)
      : Promise.resolve(promiseOrFn);
  if (done)
    promise.then(
      (result) => done(null, result),
      (error) => done(error),
    );
  return promise;
};
