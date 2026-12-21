// Single request worker. Model and budget are fixed by LifeOS, never by note content.
// No HTTP listener, tool execution, credentials, files with prompts or cross-chat cache.
#include "llama.h"
#include <algorithm>
#include <charconv>
#include <cstdio>
#include <iostream>
#include <memory>
#include <string>
#include <string_view>
#include <vector>

namespace {
constexpr int maxContext = 16384;
constexpr int maxBatch = 512;
constexpr size_t maxInputBytes = 640 * 1024;
constexpr int invalidInput = 10, loadFailed = 11, tooLong = 12, outputLimit = 13, inferenceFailed = 14;
constexpr const char *json = R"grammar(root ::= dict
dict ::= "{" pad (pair ("," pad pair)*)? "}"
pair ::= str pad ":" pad val pad
list ::= "[" pad (val pad ("," pad val pad)*)? "]"
val ::= str | dict | list | num | "true" | "false" | "null"
num ::= "-"? ("0" | [1-9] [0-9]*) ("." [0-9]+)? ([eE] [+-]? [0-9]+)?
str ::= "\"" ([^"\\\x00-\x1f] | "\\" (["\\bfnrt/] | "u" hex hex hex hex))* "\""
hex ::= [A-Fa-f0-9]
pad ::= [ \n\r\t]{0,8}
)grammar";

template <typename T, void (*release)(T *)>
using Owner = std::unique_ptr<T, decltype(release)>;

int generate(const char *path, const std::string &prompt, int limit, bool structured) {
    auto params = llama_model_default_params();
    params.n_gpu_layers = -1;
    Owner<llama_model, llama_model_free> model(llama_model_load_from_file(path, params), llama_model_free);
    if (!model) return loadFailed;
    const auto *vocab = llama_model_get_vocab(model.get());
    std::vector<llama_token> tokens(maxContext);
    const int count = llama_tokenize(vocab, prompt.data(), int(prompt.size()), tokens.data(),
                                     int(tokens.size()), false, true);
    if (count < 0 || count > maxContext - limit) return tooLong;
    if (!count) return invalidInput;

    auto opts = llama_context_default_params();
    opts.n_ctx = std::max(count + limit, maxBatch);
    opts.n_batch = maxBatch;
    opts.n_ubatch = maxBatch;
    opts.n_threads = 3;
    opts.n_threads_batch = 4;
    Owner<llama_context, llama_free> ctx(llama_init_from_model(model.get(), opts), llama_free);
    if (!ctx) return loadFailed;
    Owner<llama_batch_ext, llama_batch_ext_free> batch(llama_batch_ext_init(ctx.get()), llama_batch_ext_free);
    Owner<llama_sampler, llama_sampler_free> sampler(llama_sampler_chain_init(llama_sampler_chain_default_params()), llama_sampler_free);
    if (!batch || !sampler) return loadFailed;
    if (structured) {
        auto *grammar = llama_sampler_init_grammar(vocab, json, "root");
        if (!grammar) return inferenceFailed;
        llama_sampler_chain_add(sampler.get(), grammar);
    }
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_greedy());

    int pos = 0;
    auto decode = [&](const llama_token *ids, int size) {
        llama_batch_ext_clear(batch.get());
        for (int i = 0; i < size; i++) {
            int slot = llama_batch_ext_add_token(batch.get(), 0, ids[i]);
            llama_pos position = pos++;
            if (slot < 0 || !llama_batch_ext_set_pos(batch.get(), slot, &position)) return false;
        }
        if (!llama_batch_ext_set_output_logits(batch.get(), size - 1, true)) return false;
        return llama_process(ctx.get(), LLAMA_PROCESS_TYPE_DECODE, batch.get()) == 0;
    };
    while (pos < count) {
        if (!decode(tokens.data() + pos, std::min(maxBatch, count - pos))) return inferenceFailed;
    }
    std::string reply;
    for (int i = 0; i < limit; i++) {
        llama_token next = llama_sampler_sample(sampler.get(), ctx.get(), -1);
        if (llama_vocab_is_eog(vocab, next)) {
            if (reply.empty()) return inferenceFailed;
            std::cout << reply;
            return 0;
        }
        char bytes[4096];
        int n = llama_token_to_piece(vocab, next, bytes, sizeof(bytes), 0, false);
        if (n < 0 || reply.size() + n > 96000) return outputLimit;
        reply.append(bytes, n);
        if (!decode(&next, 1)) return inferenceFailed;
    }
    return outputLimit;
}
} // namespace

int main(int argc, char **argv) {
    if (argc != 4) return invalidInput;
    int limit = 0;
    const std::string_view budget(argv[2]), mode(argv[3]);
    auto end = budget.data() + budget.size();
    auto num = std::from_chars(budget.data(), end, limit);
    if (num.ec != std::errc() || num.ptr != end || limit < 1 || limit > 3200 ||
        (mode != "json" && mode != "text")) return invalidInput;
    std::string text;
    char buffer[8192];
    while (std::cin.read(buffer, sizeof(buffer)) || std::cin.gcount()) {
        if (text.size() + std::cin.gcount() > maxInputBytes) return tooLong;
        text.append(buffer, std::cin.gcount());
    }
    if (text.empty() || std::cin.bad()) return invalidInput;
    llama_log_set([](enum ggml_log_level, const char *, void *) {}, nullptr);
    llama_backend_init();
    int result = generate(argv[1], text, limit, mode == "json");
    llama_backend_free();
    return result;
}
