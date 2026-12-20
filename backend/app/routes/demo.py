from flask import Blueprint, current_app, jsonify
from flask_jwt_extended import get_jwt, jwt_required
from ..demo_workspaces import create_workspace

demo_bp = Blueprint('demo', __name__, url_prefix='/api/demo')

@demo_bp.post('/start')
def start_demo():
    if not current_app.config.get('DEMO_ENABLED', True):
        return jsonify({'error': 'Interactive demo is unavailable.'}), 503
    try:
        return jsonify(create_workspace()), 201
    except RuntimeError as exc:
        return jsonify({'error': str(exc)}), 503
    except Exception:
        current_app.logger.exception('Could not create demo workspace')
        return jsonify({'error': 'Could not start demo. Please try again.'}), 500

@demo_bp.post('/end')
@jwt_required()
def end_demo():
    if get_jwt().get('demo_workspace') != current_app.config.get('DEMO_WORKSPACE_ID'):
        return jsonify({'error': 'Invalid demo workspace.'}), 403
    return jsonify({'message': 'Demo workspace ended.'})
