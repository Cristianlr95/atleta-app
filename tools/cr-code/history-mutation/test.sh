#!/usr/bin/env bash
set -u
if [[ ${1:-} == coverage ]]; then
  mkdir -p coverage
  node --test --experimental-test-coverage --test-reporter=lcov --test-reporter-destination=coverage/lcov.info tests/contract.test.ts || exit 70
  exit 0
fi
out=$(node --test tests/contract.test.ts 2>&1); rc=$?; printf '%s\n' "$out"; if [[ $rc == 0 ]]; then exit 0; fi
if [[ $out == *'ERR_ASSERTION'* ]]; then exit 1; fi
exit 70
