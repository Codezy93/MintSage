#!/bin/sh
set -eu
set -a
. /run/mintsage/identity/session.env
set +a
exec "$@"
