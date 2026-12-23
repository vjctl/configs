-- Maki 0.8 names the loaded chunk with its path, wrapped by Luau.
local source = debug.info(1, "s")
local script = source:match('^%[string "(.*)"%]$') or source:gsub("^@", "")
local proxy = script:gsub("[^/\\]+$", "../proxy/server.mjs")

maki.provider.register({
  slug = "cursor",
  display_name = "Cursor",
  codec = "openai",
  family = "generic",
  api_key_env = "CURSOR_API_KEY",
  default_model = "auto",
  models = { { prefixes = { "auto" }, tier = "medium" } },
  openai = {
    thinking = {
      dialect = "standard",
      effort = { supported = { "minimal", "low", "medium", "high", "xhigh", "max" }, send_off = true },
    },
  },
  auth = function(ctx)
    local job = maki.fn.jobfind("cursor") or assert(maki.fn.jobstart({ "node", proxy }, {
      name = "cursor",
      scope = "plugin",
    }))
    for _ = 1, 100 do
      local info = maki.fn.jobinfo(job)
      if not info or info.status ~= "running" then
        local detail = info and table.concat(info.stderr_lines, "\n") or ""
        error("Cursor exited: " .. (detail ~= "" and detail or proxy))
      end
      local port = tonumber(info.stdout_lines[1])
      if port then
        return { base_url = "http://127.0.0.1:" .. port .. "/v1", headers = ctx.headers }
      end
      maki.async.sleep(50)
    end
    maki.fn.jobstop(job)
    error("Timed out waiting for Cursor")
  end,
})
