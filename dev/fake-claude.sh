#!/bin/sh
# Stand-in for Claude Code in the test container (installed into the sandbox by session.sh).
# Answers what the extension asks. State lives in the sandbox home:
# ~/.fake-signed-in (exists = signed in) and ~/fake-usage.json (output of /usage).
case "$*" in
    "auth status --json")
        if [ -e ~/.fake-signed-in ]; then
            echo '{"loggedIn":true,"authMethod":"claude.ai","email":"you@example.com","subscriptionType":"max","loginExpiresAt":"2027-01-11T20:52:10.981Z"}'
        else
            echo '{"loggedIn":false,"authMethod":"none","loginExpiresAt":null}'
            exit 1 # like the real one
        fi ;;
    "auth login --claudeai")
        echo "Opening browser to sign in…"
        echo "If the browser didn't open, visit:"
        echo "https://claude.ai/oauth/authorize?z-example"
        printf "Paste code here if prompted > "
        read -r code && [ "$code" = "good-code" ] && touch ~/.fake-signed-in && echo "Login successful." ;;
    "auth logout")
        rm -f ~/.fake-signed-in && echo "Successfully logged out." ;;
    "-p /usage --output-format json")
        if [ -e ~/.fake-signed-in ]; then cat ~/fake-usage.json
        else echo '{"is_error":false,"result":"Estimated cost:        $0.0000"}'; fi ;;
    *)
        echo "fake claude: unsupported arguments: $*" >&2; exit 1 ;;
esac
