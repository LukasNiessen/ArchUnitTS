import tty from 'tty';

/**
 * ANSI color codes for terminal output formatting
 * Inspired by popular testing frameworks like Jest, Mocha, and Vitest
 */
export class ColorUtils {
	// Color codes
	private static readonly RESET = '\x1b[0m';
	private static readonly BOLD = '\x1b[1m';
	private static readonly DIM = '\x1b[2m';

	// Text colors
	private static readonly RED = '\x1b[31m';
	private static readonly GREEN = '\x1b[32m';
	private static readonly YELLOW = '\x1b[33m';
	private static readonly BLUE = '\x1b[34m';
	private static readonly MAGENTA = '\x1b[35m';
	private static readonly CYAN = '\x1b[36m';
	private static readonly WHITE = '\x1b[37m';
	private static readonly GRAY = '\x1b[90m';

	// Background colors
	private static readonly BG_RED = '\x1b[41m';
	private static readonly BG_GREEN = '\x1b[42m';

	/**
	 * Colors are for terminals only. In this order:
	 * - `NO_COLOR` set to a non-empty value turns colors off
	 * - `FORCE_COLOR` turns them on, unless it is `0` or `false` (then off)
	 * - `CI=true` turns them off
	 * - otherwise colors are on when standard output is a terminal
	 *
	 * Output that a program reads (a coding agent running the tests, a log file)
	 * therefore stays free of escape codes.
	 */
	private static get shouldUseColors(): boolean {
		const env = process.env;
		if (env.NO_COLOR) {
			return false;
		}
		if (env.FORCE_COLOR !== undefined) {
			const force = env.FORCE_COLOR.trim().toLowerCase();
			return force !== '0' && force !== 'false';
		}
		if (env.CI === 'true') {
			return false;
		}
		return this.isTerminal();
	}

	private static isTerminal(): boolean {
		const stdout = process.stdout;
		if (stdout && typeof stdout.isTTY === 'boolean') {
			return stdout.isTTY;
		}
		// Some test environments (Jest's, for one) hide `isTTY` on the stream,
		// so ask about the file descriptor itself.
		try {
			return tty.isatty(1);
		} catch {
			return false;
		}
	}

	/**
	 * Apply color formatting if colors are supported
	 */
	private static colorize(text: string, colorCode: string): string {
		if (!this.shouldUseColors) {
			return text;
		}
		return `${colorCode}${text}${this.RESET}`;
	}

	// Public color methods
	static red(text: string): string {
		return this.colorize(text, this.RED);
	}

	static green(text: string): string {
		return this.colorize(text, this.GREEN);
	}

	static yellow(text: string): string {
		return this.colorize(text, this.YELLOW);
	}

	static blue(text: string): string {
		return this.colorize(text, this.BLUE);
	}

	static magenta(text: string): string {
		return this.colorize(text, this.MAGENTA);
	}

	static cyan(text: string): string {
		return this.colorize(text, this.CYAN);
	}

	static gray(text: string): string {
		return this.colorize(text, this.GRAY);
	}

	static dim(text: string): string {
		return this.colorize(text, this.DIM);
	}

	static bold(text: string): string {
		return this.colorize(text, this.BOLD);
	}

	static redBold(text: string): string {
		return this.colorize(text, this.BOLD + this.RED);
	}

	static greenBold(text: string): string {
		return this.colorize(text, this.BOLD + this.GREEN);
	}

	/**
	 * Format a clickable file path with colors
	 * File path in blue, line:column numbers in gray/dim
	 */
	static formatFilePath(filePath: string): string {
		// Split the path and line:column info
		const parts = filePath.split(':');
		if (parts.length >= 3) {
			// We have file:line:column format
			const file = parts.slice(0, -2).join(':'); // Handle paths with colons and ensure forward slashes
			const line = parts[parts.length - 2];
			const column = parts[parts.length - 1];

			return `${this.blue(file)}${this.gray(`:${line}:${column}`)}`;
		}

		// Fallback: just color the whole path blue and ensure forward slashes
		return this.blue(filePath);
	}

	/**
	 * Format a violation number (e.g., "1.", "2.")
	 */
	static formatViolationNumber(number: string): string {
		return this.redBold(number);
	}

	/**
	 * Format a violation type/category
	 */
	static formatViolationType(type: string): string {
		return this.red(type);
	}

	/**
	 * Format rule descriptions
	 */
	static formatRule(rule: string): string {
		return this.yellow(rule);
	}

	/**
	 * Format metric values
	 */
	static formatMetricValue(value: string): string {
		return this.cyan(value);
	}

	/**
	 * Format success messages
	 */
	static formatSuccess(message: string): string {
		return this.green(message);
	}

	/**
	 * Format error summary headers
	 */
	static formatErrorSummary(message: string): string {
		return this.redBold(message);
	}
}
