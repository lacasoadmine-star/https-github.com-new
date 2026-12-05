"""Scientific figure of the hypothetical model; no game outcomes are generated."""
from pathlib import Path
import math
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.ticker import PercentFormatter

output = Path(__file__).resolve().parent / 'evidence'
output.mkdir(exist_ok=True)
n, p, gross = 100, 0.04, 24
x = list(range(16))
probabilities = [math.comb(n, k) * p**k * (1-p)**(n-k) for k in x]
fig, ax = plt.subplots(figsize=(10, 5.4), layout='constrained')
ax.bar(x, probabilities, color=['#2878a3' if gross*k <= n else '#a84a55' for k in x], width=0.76)
ax.axvline(n*p, color='#123342', linestyle='--', linewidth=1.4, label='Expected winning rounds: 4')
ax.axvspan(4.5, 15.6, color='#a84a55', alpha=0.055)
ax.text(7.3, max(probabilities)*0.92, '5+ winning rounds: house loses in this sample\nProbability ≈ 37.11%', color='#783640', fontsize=11)
ax.set(title='4% win probability × 24x gross payout: an illustrative 100-bet sample', xlabel='Number of winning rounds in 100 independent bets', ylabel='Probability', xlim=(-0.6, 15.6))
ax.set_xticks(x)
ax.yaxis.set_major_formatter(PercentFormatter(1))
ax.spines[['top', 'right']].set_visible(False)
ax.grid(axis='y', alpha=0.16)
ax.set_axisbelow(True)
ax.legend(frameon=False, loc='upper right')
fig.supxlabel('1 ETB per bet. Expected RTP: 96%; expected house GGR: 4 ETB. Neither figure guarantees a sample result.\nHypothetical mathematics only — not a provider profile, live configuration or forecast.', fontsize=9)
fig.savefig(output / 'hypothetical-distribution.png', dpi=160)
fig.savefig(output / 'hypothetical-distribution.svg')
svg = output / 'hypothetical-distribution.svg'
svg.write_text('\n'.join(line.rstrip() for line in svg.read_text().splitlines()) + '\n')
