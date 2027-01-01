'use strict';

const FEE_BUILD = Symbol('feeBuild');
const BUILD_BUDGET_MS = 2900;

function createFeeBuild(signal) {
    return { deadline: Date.now() + BUILD_BUDGET_MS, signal, quote: undefined };
}

function remainingMs(build) {
    return Math.max(0, build.deadline - Date.now());
}

// One deadline covers all added reads; cancellation also reaches the HTTP request.
async function readWithinBudget(build, read) {
    if (build.signal && build.signal.aborted) throw abortError();
    const timeoutMs = remainingMs(build);
    if (!timeoutMs) return null;
    const controller = new AbortController();
    let timer, onAbort;
    const stopped = new Promise((resolve, reject) => {
        timer = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs);
        onAbort = () => { controller.abort(); reject(abortError()); };
        if (build.signal) build.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
        return await Promise.race([Promise.resolve().then(() => read({
            signal: controller.signal, timeoutMs, noRetry: true,
        })), stopped]);
    } finally {
        clearTimeout(timer);
        if (build.signal) build.signal.removeEventListener('abort', onAbort);
    }
}

function abortError() {
    const error = new Error('Fee check aborted');
    error.name = 'AbortError';
    return error;
}

module.exports = { FEE_BUILD, createFeeBuild, remainingMs, readWithinBudget };
