#!/bin/bash
cd "$(dirname "$0")/backend"
source ../../ma-agent-venv/bin/activate
echo "Starting MA Dashboard Backend..."
echo "Python: $(which python)"
python app.py