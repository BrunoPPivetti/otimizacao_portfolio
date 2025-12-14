from flask import Flask, request, jsonify, render_template
from analysis import analyze_portfolio, optimize_portfolio
import traceback

app = Flask(__name__)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/analyze', methods=['POST'])
def analyze():
    try:
        req_data = request.get_json()
        tickers = req_data.get('tickers')
        weights = req_data.get('weights')
        risk_free_rate = req_data.get('risk_free_rate', 0.04)
        
        # Basic validation
        if not tickers or not weights or len(tickers) != len(weights):
            return jsonify({"error": "Invalid input: tickers and weights must match"}), 400
            
        results = analyze_portfolio(tickers, weights, risk_free_rate)
        return jsonify(results)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/api/optimize', methods=['POST'])
def optimize():
    try:
        req_data = request.get_json()
        tickers = req_data.get('tickers')
        risk_free_rate = req_data.get('risk_free_rate', 0.04)
        
        if not tickers:
             return jsonify({"error": "No tickers provided"}), 400
             
        results = optimize_portfolio(tickers, risk_free_rate)
        return jsonify(results)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True)
